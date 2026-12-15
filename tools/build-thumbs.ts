// Writes the picker's WebP thumbnails into public/thumbs/ from a local asset
// copy (npm run assets:pull): the full-size PNGs of poses, hand poses, scenes
// and props, and the middle frame of each animation GIF. Existing outputs are
// kept, so names stay stable and reruns only add what is new.
// Model thumbnails are 3D renders: see tools/render-model-thumbs.ts.
//
//   npm run thumbs:build
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { thumbTarget, type ThumbKind } from "../src/config/thumbs.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIBRARY = join(ROOT, "public", "reference", "library");
const OUT = join(ROOT, "public", "thumbs");
const SIZE = 160;
const QUALITY = 72;
const PARALLEL = 8;

const SETS: [ThumbKind, string][] = [
  ["poses", join(LIBRARY, "extracted_poses_imgs")],
  ["hand-poses", join(LIBRARY, "hand_poses_imgs")],
  ["scenes", join(LIBRARY, "scenes_imgs")],
  ["props", join(LIBRARY, "props_images")],
  ["animations", join(ROOT, "public", "vendor", "mocap", "gifs")],
];

async function convert(source: string, target: string): Promise<void> {
  // A GIF's middle frame is the most representative still of the motion.
  const pages = source.endsWith(".gif") ? ((await sharp(source).metadata()).pages ?? 1) : 1;
  await sharp(source, { page: Math.floor(pages / 2) })
    .resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY, alphaQuality: 80 })
    .toFile(target);
}

let written = 0;
let failed = 0;
for (const [kind, dir] of SETS) {
  if (!existsSync(dir)) {
    console.log(`skip ${kind}: ${dir} is missing (run npm run assets:pull)`);
    continue;
  }
  mkdirSync(join(OUT, kind), { recursive: true });
  const jobs = readdirSync(dir)
    .filter((name) => /\.(png|gif)$/i.test(name))
    .map((name) => ({ source: join(dir, name), target: join(OUT, thumbTarget(kind, name)) }))
    .filter((job) => !existsSync(job.target));
  for (let i = 0; i < jobs.length; i += PARALLEL) {
    await Promise.all(jobs.slice(i, i + PARALLEL).map(async (job) => {
      try {
        await convert(job.source, job.target);
        written += 1;
      } catch (err) {
        failed += 1;
        console.log("FAIL", job.source, err instanceof Error ? err.message : err);
      }
    }));
  }
  console.log(`${kind}: ${jobs.length} new`);
}
console.log(`${written} thumbnails written, ${failed} failed -> ${OUT}`);
if (failed) process.exitCode = 1;
