import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { PosableSkeleton } from "../PosableSkeleton";
import { makeScaledSkeleton, makeSkeleton } from "./posingFixtures";

function lowest(skeleton: PosableSkeleton): number {
  skeleton.root.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  return Math.min(...skeleton.getBoneNames().map((n) => skeleton.getBone(n)!.getWorldPosition(p).y));
}

// Both thighs swung 90 degrees forward: the feet rise to hip height, so a
// clip frame like this floats unless the hips are dropped.
const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const SIT: Record<string, [number, number, number, number]> = {
  LeftUpLeg: [q.x, q.y, q.z, q.w],
  RightUpLeg: [q.x, q.y, q.z, q.w],
};

describe("PosableSkeleton.groundToRest", () => {
  for (const [label, make] of [
    ["default rig", () => makeSkeleton()],
    ["scaled rig", () => makeScaledSkeleton(37)],
  ] as const) {
    it(`puts the lowest joint back at its rest height (${label})`, () => {
      const skeleton = make();
      const rest = lowest(skeleton);
      const hipsBefore = skeleton.getRootBone()!.getWorldPosition(new THREE.Vector3()).y;

      skeleton.applyPose(SIT);
      expect(lowest(skeleton)).toBeGreaterThan(rest + 1e-3);
      skeleton.groundToRest();
      skeleton.groundToRest(); // idempotent

      expect(lowest(skeleton)).toBeCloseTo(rest, 5);
      expect(skeleton.getRootBone()!.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(hipsBefore);

      // The next ordinary pose must not inherit the lowered hips.
      skeleton.applyPose({});
      expect(skeleton.getRootBone()!.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(hipsBefore, 5);
    });
  }
});
