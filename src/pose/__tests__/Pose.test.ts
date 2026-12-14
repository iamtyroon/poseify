import { describe, expect, it } from "vitest";
import {
  collectTags,
  filterPoses,
  poseFromJson,
  poseToJson,
  type Pose,
} from "../Pose";
import {
  anglesToPose,
  isValidPose,
  mergePoses,
  mirrorPose,
  withBone,
} from "../PoseAuthoring";

describe("pose authoring", () => {
  it("converts degrees to a unit quaternion", () => {
    const q = anglesToPose({ Spine: [0, 90, 0] }).Spine;
    expect(q).toHaveLength(4);
    expect(Math.hypot(...q)).toBeCloseTo(1, 6);
  });

  it("produces an identity quaternion for zero angles", () => {
    const pose = anglesToPose({ Head: [0, 0, 0] });
    expect(pose.Head[0]).toBeCloseTo(0, 6);
    expect(pose.Head[3]).toBeCloseTo(1, 6);
  });

  it("mirrors a pose left to right", () => {
    const mirrored = mirrorPose(anglesToPose({ LeftArm: [0, 0, 40] }));
    expect(mirrored.LeftArm).toBeUndefined();
    expect(mirrored.RightArm).toBeDefined();
  });

  it("mirroring twice returns to the original", () => {
    const original = anglesToPose({
      LeftArm: [10, 20, 30],
      Spine: [0, 15, 0],
    });
    const round = mirrorPose(mirrorPose(original));
    for (const [bone, q] of Object.entries(original)) {
      const r = round[bone];
      expect(r[0]).toBeCloseTo(q[0], 5);
      expect(r[1]).toBeCloseTo(q[1], 5);
      expect(r[2]).toBeCloseTo(q[2], 5);
      expect(r[3]).toBeCloseTo(q[3], 5);
    }
  });

  it("merging poses lets later records win", () => {
    const a = anglesToPose({ Spine: [10, 0, 0] });
    const b = anglesToPose({ Spine: [50, 0, 0] });
    expect(mergePoses(a, b).Spine).toEqual(b.Spine);
  });

  it("withBone adds one bone without touching the rest", () => {
    const base = anglesToPose({ Spine: [10, 0, 0] });
    const next = withBone(base, "Head", 20);
    expect(next.Spine).toEqual(base.Spine);
    expect(next.Head).toBeDefined();
  });

  it("rejects non-finite pose data", () => {
    expect(isValidPose({ Spine: [0, 0, 0, 1] })).toBe(true);
    expect(isValidPose({ Spine: [0, 0, NaN, 1] })).toBe(false);
  });
});

// Small, hand-written inputs for the search API; these are not app presets.
const searchFixtures: Pose[] = [
  { id: "a", name: "Wave", tags: ["gesture"], bones: {}, source: "authored" },
  { id: "b", name: "Sword stance", tags: ["fighting"], bones: {}, source: "authored" },
  { id: "c", name: "Rest", tags: ["lying"], bones: {}, source: "authored" },
  { id: "d", name: "Low stance", tags: ["kneel", "fighting"], bones: {}, source: "authored" },
];

describe("filtering and search", () => {
  it("collects available tags from the supplied poses", () => {
    expect(collectTags(searchFixtures)).toEqual(["fighting", "gesture", "kneel", "lying"]);
  });

  it("returns everything when no filter is given", () => {
    expect(filterPoses(searchFixtures)).toHaveLength(searchFixtures.length);
  });

  it("filters by tag", () => {
    const fighting = filterPoses(searchFixtures, { tags: ["fighting"] });
    expect(fighting.length).toBeGreaterThan(0);
    expect(fighting.length).toBeLessThan(searchFixtures.length);
    for (const pose of fighting) expect(pose.tags).toContain("fighting");
  });

  it("treats multiple tags as any-match", () => {
    const both = filterPoses(searchFixtures, { tags: ["fighting", "lying"] });
    const either = searchFixtures.filter(
      (p) => p.tags.includes("fighting") || p.tags.includes("lying"),
    );
    expect(both).toHaveLength(either.length);
  });

  it("searches by name, case-insensitively", () => {
    const results = filterPoses(searchFixtures, { search: "WAVE" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((p) => /wave/i.test(p.name))).toBe(true);
  });

  it("searches by tag too", () => {
    expect(filterPoses(searchFixtures, { search: "kneel" }).length).toBeGreaterThan(
      0,
    );
  });

  it("combines search and tag filters", () => {
    const results = filterPoses(searchFixtures, {
      search: "sword",
      tags: ["fighting"],
    });
    expect(results.length).toBeGreaterThan(0);
    for (const pose of results) {
      expect(pose.tags).toContain("fighting");
      expect(/sword/i.test(pose.name)).toBe(true);
    }
  });

  it("returns nothing for a nonsense query", () => {
    expect(filterPoses(searchFixtures, { search: "zzzznotapose" })).toEqual([]);
  });
});

describe("serialisation", () => {
  const sample: Pose = {
    id: "test",
    name: "Test Pose",
    tags: ["standing"],
    bones: { Spine: [0, 0, 0, 1], Head: [0.1, 0.2, 0.3, 0.9] },
    source: "authored",
  };

  it("round-trips through JSON", () => {
    expect(poseFromJson(poseToJson(sample))).toEqual(sample);
  });

  it("returns null for malformed JSON", () => {
    expect(poseFromJson("{not json")).toBeNull();
  });

  it("returns null when required fields are missing", () => {
    expect(poseFromJson(JSON.stringify({ name: "x" }))).toBeNull();
    expect(poseFromJson(JSON.stringify({ id: "x", name: "y" }))).toBeNull();
  });

  it("drops malformed bone entries rather than failing", () => {
    const restored = poseFromJson(
      JSON.stringify({
        id: "x",
        name: "x",
        tags: ["a"],
        bones: { Spine: [0, 0, 0, 1], Bad: [1, 2] },
      }),
    );
    expect(restored).not.toBeNull();
    expect(Object.keys(restored!.bones)).toEqual(["Spine"]);
  });
});
