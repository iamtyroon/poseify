import { describe, expect, it } from "vitest";
import { readSourcedLibrary } from "../SourcedLibrary";

describe("local sourced library", () => {
  it("leaves every picker empty without a pack", () => {
    expect(readSourcedLibrary({})).toEqual({ poses: [], hands: [], scenes: [] });
  });

  it("routes local files to their own picker and skips malformed data", () => {
    const pose = { id: "fixture", name: "Test pose", tags: [], bones: { Hips: [0, 0, 0, 1] } };
    const library = readSourcedLibrary({
      "body.pose.json": JSON.stringify(pose),
      "test.scene.json": JSON.stringify({ name: "Test scene", models: [] }),
      "left.hand.json": JSON.stringify({ ...pose, side: "Left", bones: { LeftHandIndex1: [0, 0, 0, 1] } }),
      "invalid.pose.json": "{",
    });
    expect(library.poses.map((p) => p.id)).toEqual(["fixture"]);
    expect(library.hands.map((p) => p.side)).toEqual(["Left"]);
    expect(library.scenes.map((s) => s.name)).toEqual(["Test scene"]);
  });
});
