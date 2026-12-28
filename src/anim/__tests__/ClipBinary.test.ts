import { gzipSync } from "node:zlib";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { describe, expect, it, vi } from "vitest";
import { packClip } from "../../../tools/clip-pack/reference";
import type { AnimationClip } from "../Clip";
import { readClip, readClipStream } from "../ClipBinary";
import { loadClip } from "../ClipPlayer";

const part = gen.int(-10_000, 10_000).map((n) => n / 10_000);
const rotation = gen.option(gen.tuple(part, part, part, part));
const BONES = ["Hips", "LeftHand", "Kopf ü"];

/** A clip with every shape the library has, including bones some frames leave out. */
function clip(frames: ([number, number, number, number] | null)[][], name: string): AnimationClip {
  return {
    id: "a-1", name, tags: ["poseify"], frameRate: 30, frameCount: frames.length,
    durationSeconds: (frames.length - 1) / 30, drivenBones: BONES,
    frames: frames.map((row) => ({
      rotations: Object.fromEntries(row.flatMap((q, i) => (q ? [[BONES[i], q.map((n) => n + 0)]] : []))),
    })),
  } as AnimationClip;
}

propTest(
  "a packed clip reads back exactly as it was",
  property(
    gen.array(gen.tuple(rotation, rotation, rotation), { minLength: 1, maxLength: 12 }),
    gen.string({ maxLength: 8, charset: "unicode" }),
    (frames, name) => {
      const original = clip(frames as never, name);
      expect(readClip(packClip(original))).toEqual(original);
    },
  ),
);

describe("a packed clip", () => {
  const original = clip([[[0.0307, -0.9986, 0, 1], null, [0, 0, 0, 1]]], "Wave");

  it("reads from a gzipped download", async () => {
    const body = new Response(gzipSync(packClip(original)) as unknown as BodyInit).body!;
    expect(await readClipStream(body)).toEqual(original);
  });

  it("is refused when it is something else, or cut short", () => {
    expect(() => readClip(new TextEncoder().encode("<!doctype html> not a clip"))).toThrow("Not a packed clip");
    expect(() => readClip(packClip(original).subarray(0, -1))).toThrow("cut short");
  });

  it("is what the app downloads to play a clip", async () => {
    const fetched = vi.spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(gzipSync(packClip(original)) as unknown as BodyInit));
    expect(await loadClip("a-1")).toEqual(original);
    expect(String(fetched.mock.calls[0][0])).toMatch(/\/clips\/a-1\.clip$/);
    fetched.mockRestore();
  });
});
