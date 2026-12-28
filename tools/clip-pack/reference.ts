// The clip packer in TypeScript, kept to check tools/clip-pack/pack.blood
// against: the bytes its test expects came from here.
//
//   bun tools/clip-pack/reference.ts <clips folder> <output folder>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { AnimationClip } from "../../src/anim/Clip";

const UNIT = 10_000;
const ABSENT = 20_000;

export function packClip(clip: AnimationClip): Uint8Array {
  const text = (value: string): Buffer => {
    const body = Buffer.from(value);
    const size = Buffer.alloc(2);
    size.writeUInt16LE(body.length);
    return Buffer.concat([size, body]);
  };
  const head = Buffer.alloc(20);
  head.write("PCL1");
  head.writeUInt16LE(clip.frameRate, 4);
  head.writeUInt16LE(clip.drivenBones.length, 6);
  head.writeUInt32LE(clip.frames.length, 8);
  head.writeDoubleLE(clip.durationSeconds, 12);
  const tags = Buffer.alloc(2);
  tags.writeUInt16LE(clip.tags.length);

  const total = clip.drivenBones.length * 4 * clip.frames.length;
  const body = Buffer.alloc(total * 2);
  let i = 0;
  for (const bone of clip.drivenBones) {
    for (let part = 0; part < 4; part += 1) {
      let previous = 0;
      for (const { rotations } of clip.frames) {
        const rotation = rotations[bone];
        const value = rotation ? Math.round(rotation[part] * UNIT) : part === 0 ? ABSENT : 0;
        const change = value - previous;
        body[i] = change & 255;
        body[total + i] = (change >> 8) & 255;
        previous = value;
        i += 1;
      }
    }
  }
  return Buffer.concat([
    head, text(clip.id), text(clip.name), ...clip.drivenBones.map(text), tags, ...clip.tags.map(text), body,
  ]);
}

if (process.argv[1]?.endsWith("reference.ts")) {
  const [source, target] = process.argv.slice(2);
  mkdirSync(target, { recursive: true });
  for (const file of readdirSync(source).filter((name) => name.endsWith(".json"))) {
    const clip = JSON.parse(readFileSync(join(source, file), "utf8")) as AnimationClip;
    writeFileSync(join(target, file.replace(/\.json$/, ".clip")), gzipSync(packClip(clip), { level: 9 }));
  }
}
