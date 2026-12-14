// Renders props_images/ thumbnails for props that have none: the author props
// extracted from scenes and library props catalogued with hasThumb: false.
// Needs the dev server running (npm run dev) and a Playwright Chromium
// (npx playwright-core install chromium), or BROWSER_PATH to a Chrome/Edge exe.
//
//   npx vite-node tools/render-prop-thumbs.ts [http://127.0.0.1:5173]
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CUSTOM_PROP_BASE, CUSTOM_PROP_CATALOG } from "../src/props/CustomPropCatalog";
import { VENDOR_PROP_BASE, VENDOR_PROP_CATALOG } from "../src/props/VendorPropCatalog";

const BASE = process.argv[2] ?? "http://127.0.0.1:5173";
const OUT = join(import.meta.dirname, "..", "public", "reference", "library", "props_images");

const jobs = [
  ...CUSTOM_PROP_CATALOG.map((e) => ({ slug: e.id, url: `${CUSTOM_PROP_BASE}/${e.file}` })),
  ...VENDOR_PROP_CATALOG.filter((e) => !e.hasThumb).map((e) => ({ slug: e.slug, url: `${VENDOR_PROP_BASE}/${e.file}` })),
].filter((job) => !existsSync(join(OUT, `${job.slug}.png`)));

const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
await page.goto(BASE);
let failed = 0;
for (const job of jobs) {
  try {
    // A string, so vite-node does not rewrite the browser-side import().
    const png: string = await page.evaluate(
      `import("/tools/prop-thumb-page.ts").then((m) => m.renderPropThumb(${JSON.stringify(job.url)}))`,
    );
    writeFileSync(join(OUT, `${job.slug}.png`), Buffer.from(png.split(",")[1], "base64"));
    console.log("ok  ", job.slug);
  } catch (err) {
    failed += 1;
    console.log("FAIL", job.slug, err instanceof Error ? err.message.split("\n")[0] : err);
  }
}
await browser.close();
console.log(`${jobs.length - failed}/${jobs.length} thumbnails written to ${OUT}`);
