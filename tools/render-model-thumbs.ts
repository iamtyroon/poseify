// Renders public/thumbs/models/<id>.webp for every library model, the same
// way the Models picker used to draw them live (src/models/ModelThumbnail.ts).
// Needs a local asset copy (npm run assets:pull) and the dev server; requests
// for dataset files are answered from public/, so nothing is downloaded:
//   npm run dev
//   node tools/render-model-thumbs.ts [http://127.0.0.1:5173]
// and a Playwright Chromium (npx playwright-core install chromium), or
// BROWSER_PATH to a Chrome/Edge exe.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
// No src/ imports here: vite-node hangs on them while the dev server runs, so
// the page supplies the model list.

const BASE = process.argv[2] ?? "http://127.0.0.1:5173";
const OUT = join(import.meta.dirname, "..", "public", "thumbs");
mkdirSync(join(OUT, "models"), { recursive: true });

const target = (id: string): string => join(OUT, "models", `${id}.webp`);
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.route(/huggingface\.co\/datasets\/[^/]+\/poseify-assets\/resolve\/[^/]+\/([^?]+)/, (route) => {
  const path = decodeURIComponent(new URL(route.request().url()).pathname.split("/resolve/")[1].replace(/^[^/]+\//, ""));
  return route.fulfill({ path: join(import.meta.dirname, "..", "public", path) });
});
await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 120_000 });
const ids: string[] = await page.evaluate(
  `import("/src/models/VendorCatalog.ts").then((m) => m.VENDOR_CATALOG.map((e) => e.id))`,
);
const jobs = ids.filter((id) => !existsSync(target(id)));
let failed = 0;
for (const id of jobs) {
  // A string, so the import() runs in the page, not in Node. The
  // page's own catalog entry is used, so paths resolve as the app resolves them.
  const png: string | null = await page.evaluate(
    `Promise.all([import("/src/models/ModelThumbnail.ts"), import("/src/models/ModelCatalog.ts")])
      .then(([t, c]) => t.modelThumbnail(c.findModel(${JSON.stringify(id)})))`,
  );
  if (!png) {
    failed += 1;
    console.log("FAIL", id);
    continue;
  }
  await sharp(Buffer.from(png.split(",")[1], "base64")).webp({ quality: 80, alphaQuality: 80 })
    .toFile(target(id));
  console.log("ok  ", id);
}
await browser.close();
console.log(`${jobs.length - failed}/${jobs.length} model thumbnails written`);
if (failed) process.exitCode = 1;
