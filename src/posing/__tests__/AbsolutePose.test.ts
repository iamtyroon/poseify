import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PosableSkeleton } from "../PosableSkeleton";
import { buildFixture, testConfig } from "./posingFixtures";

// Real Mixamo rigs rest with large local twists (LeftShoulder ~ (1.56, -0.22,
// -1.61) rad). Reference-library poses store absolute local rotations, so an
// untouched bone carries that rest value, not identity.
const REST = new THREE.Euler(1.56, -0.22, -1.61);

function twistedSkeleton(): { skeleton: PosableSkeleton; bone: THREE.Bone } {
  const { root, bones } = buildFixture();
  const bone = bones.get("LeftShoulder")!;
  bone.quaternion.setFromEuler(REST);
  root.updateMatrixWorld(true);
  return { skeleton: new PosableSkeleton(root, testConfig("twisted")), bone };
}

describe("PosableSkeleton.fromAbsolute", () => {
  it("leaves a bone at rest when the absolute value is its rest rotation", () => {
    const { skeleton, bone } = twistedSkeleton();
    const rest = new THREE.Quaternion().setFromEuler(REST);
    skeleton.applyPose(skeleton.fromAbsolute({ LeftShoulder: [rest.x, rest.y, rest.z, rest.w] }));
    expect(bone.quaternion.angleTo(rest)).toBeLessThan(1e-6);
  });

  it("lands exactly on the absolute rotation instead of doubling the rest twist", () => {
    const { skeleton, bone } = twistedSkeleton();
    const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(2.5, -0.18, -1.19));
    skeleton.applyPose(skeleton.fromAbsolute({ LeftShoulder: [target.x, target.y, target.z, target.w] }));
    expect(bone.quaternion.angleTo(target)).toBeLessThan(1e-6);
  });
});
