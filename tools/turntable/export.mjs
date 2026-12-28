// Opens the live poseify, loads a library scene and saves it as a GLB that
// stands centred on the floor, ready for turntable.blood.
//
//   node tools/turntable/export.mjs "Fighter holding sword pose" pose.glb
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const [scene, target] = process.argv.slice(2);
if (!scene || !target) throw new Error('usage: node tools/turntable/export.mjs "<scene name>" <file.glb>');
const HEIGHT = 1.9;

const browser = await chromium.launch({
  // CHROME points at a browser when Chrome is not installed.
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(120_000);
  const button = (name) => page.getByRole("button", { name }).first();
  await page.goto(process.env.POSEIFY_URL ?? "https://iamtyroon.github.io/poseify/");
  await button(/A full scene/).click();
  await page.getByPlaceholder(/search/i).first().fill(scene);
  await page.locator(".tile:visible", { hasText: scene }).first().click();
  await button("Export").click();
  const save = button(/Save whole scene in colour/);
  await save.and(page.locator(":enabled")).waitFor();
  // Figures and props arrive one by one; wait until the downloads stop.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(3000);
  const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
  await download.saveAs(target);
} finally {
  await browser.close();
}
await writeFile(target, standing(await readFile(target)));

/** The GLB with its scene under one new node that centres it, feet on the floor, HEIGHT tall. */
function standing(glb) {
  const jsonSize = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + jsonSize));
  const corners = doc.meshes.flatMap((mesh) => mesh.primitives.map((p) => doc.accessors[p.attributes.POSITION]));
  const low = [0, 1, 2].map((i) => Math.min(...corners.map((a) => a.min[i])));
  const high = [0, 1, 2].map((i) => Math.max(...corners.map((a) => a.max[i])));
  const scale = HEIGHT / (high[1] - low[1]);
  const root = doc.scenes[doc.scene ?? 0];
  doc.nodes.push({
    children: root.nodes,
    scale: [scale, scale, scale],
    translation: [-scale * (low[0] + high[0]) / 2, -scale * low[1], -scale * (low[2] + high[2]) / 2],
  });
  root.nodes = [doc.nodes.length - 1];

  const text = Buffer.from(JSON.stringify(doc));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const rest = glb.subarray(20 + jsonSize);
  const head = Buffer.from(glb.subarray(0, 20));
  head.writeUInt32LE(20 + json.length + rest.length, 8);
  head.writeUInt32LE(json.length, 12);
  return Buffer.concat([head, json, rest]);
}
