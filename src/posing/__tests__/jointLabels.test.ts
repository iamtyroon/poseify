import { describe, expect, it } from "vitest";
import { CORE_BONES } from "../../rig/RigContract";
import { jointLabel } from "../jointLabels";

describe("jointLabel", () => {
  it("gives every core joint its own everyday name", () => {
    const labels = CORE_BONES.map(jointLabel);
    expect(new Set(labels).size).toBe(CORE_BONES.length);
    expect(labels.filter((label) => /[a-z][A-Z]|\d/.test(label))).toEqual([]);
  });

  it("names sides, fingers and unknown bones", () => {
    expect(jointLabel("LeftForeArm")).toBe("Left elbow");
    expect(jointLabel("RightHandIndex2")).toBe("Right index finger 2");
    expect(jointLabel("LeftHandThumb1")).toBe("Left thumb 1");
    expect(jointLabel("Tail_03")).toBe("Tail_03");
  });
});
