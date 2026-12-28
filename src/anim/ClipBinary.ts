// Reader for the packed clips tools/clip-pack (written in Blood) makes from
// the clip JSON. Nothing is lost: rotations are stored with four decimals, so
// each is a whole number of ten-thousandths.
//
// A file is gzip around, little endian:
//   "PCL1"  u16 frames per second  u16 bones  u32 frames  f64 seconds
//   per text (id, name, then each bone name): u16 bytes, UTF-8
//   u16 tags, then each tag as text
//   rotations: bone by bone, x y z w in turn, one i16 per frame, each stored
//   as the change from the frame before; all low bytes, then all high bytes.
// A frame that leaves a bone out has ABSENT for x and 0 for the rest.

import type { AnimationClip, ClipFrame } from "./Clip";

const MAGIC = "PCL1";
const UNIT = 10_000;
const ABSENT = 20_000;

export function readClip(bytes: Uint8Array): AnimationClip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  if (decoder.decode(bytes.subarray(0, 4)) !== MAGIC) throw new Error("Not a packed clip");
  const frameRate = view.getUint16(4, true);
  const boneCount = view.getUint16(6, true);
  const frameCount = view.getUint32(8, true);
  const durationSeconds = view.getFloat64(12, true);

  let at = 20;
  const count = (): number => {
    const value = view.getUint16(at, true);
    at += 2;
    return value;
  };
  const text = (): string => {
    const length = count();
    at += length;
    return decoder.decode(bytes.subarray(at - length, at));
  };
  const id = text();
  const name = text();
  const drivenBones = Array.from({ length: boneCount }, text);
  const tags = Array.from({ length: count() }, text);

  const total = boneCount * 4 * frameCount;
  if (at + total * 2 !== bytes.length) throw new Error("Packed clip is cut short");
  const channels = new Int16Array(total);
  for (let i = 0; i < total; i += 1) {
    const change = bytes[at + i] | (bytes[at + total + i] << 8);
    channels[i] = i % frameCount === 0 ? change : channels[i - 1] + change;
  }

  const frames: ClipFrame[] = Array.from({ length: frameCount }, (_, frame) => {
    const rotations: ClipFrame["rotations"] = {};
    drivenBones.forEach((bone, b) => {
      const value = (part: number): number => channels[(b * 4 + part) * frameCount + frame];
      if (value(0) === ABSENT) return;
      rotations[bone] = [value(0) / UNIT, value(1) / UNIT, value(2) / UNIT, value(3) / UNIT];
    });
    return { rotations };
  });
  return { id, name, tags, frameRate, frameCount, durationSeconds, frames, drivenBones };
}

/** Read a packed clip straight from a download. */
export async function readClipStream(body: ReadableStream<Uint8Array>): Promise<AnimationClip> {
  const unzipped = body.pipeThrough(new DecompressionStream("gzip") as ReadableWritablePair<Uint8Array, Uint8Array>);
  return readClip(new Uint8Array(await new Response(unzipped).arrayBuffer()));
}
