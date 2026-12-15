import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { ReferenceRig } from "../../anim/Clip";
import { PosableSkeleton } from "../PosableSkeleton";
import { buildFixture, testConfig } from "./posingFixtures";

/** A rig's rest pose in the form clip manifests ship (character space, parents first). */
function referenceOf(root: THREE.Object3D, bones: Map<string, THREE.Bone>): ReferenceRig {
  root.updateMatrixWorld(true);
  const nameOf = new Map([...bones].map(([n, b]) => [b as THREE.Object3D, n]));
  const rig: ReferenceRig = {};
  root.traverse((o) => {
    const name = nameOf.get(o);
    if (!name) return;
    const parent = o.parent ? nameOf.get(o.parent) ?? null : null;
    const q = o.getWorldQuaternion(new THREE.Quaternion());
    const at = o.getWorldPosition(new THREE.Vector3());
    rig[name] = { parent, rest: [q.x, q.y, q.z, q.w], at: [at.x, at.y, at.z] };
  });
  return rig;
}

/**
 * Same rest geometry, but LeftArm's local axes are twisted about the bone,
 * as the Mixamo bots' are relative to the other rigs. The forearm's local
 * rest is compensated so every joint sits exactly where it did.
 */
function twistedRig() {
  const { root, bones } = buildFixture();
  const arm = bones.get("LeftArm")!;
  const fore = bones.get("LeftForeArm")!;
  const twist = new THREE.Quaternion().setFromAxisAngle(fore.position.clone().normalize(), (2 * Math.PI) / 3);
  arm.quaternion.multiply(twist);
  fore.quaternion.premultiply(twist.clone().invert());
  root.updateMatrixWorld(true);
  return new PosableSkeleton(root, testConfig("twisted"));
}

const bend = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0.9, -0.6));
const unit = (x: number, y: number, z: number, w: number): [number, number, number, number] => {
  const q = new THREE.Quaternion(x, y, z, w).normalize();
  return [q.x, q.y, q.z, q.w];
};
const POSE: Record<string, [number, number, number, number]> = {
  LeftArm: unit(bend.x, bend.y, bend.z, bend.w),
  LeftForeArm: unit(0.2, 0.1, 0.3, 0.927),
  Spine1: unit(0.05, 0.1, 0, 0.994),
};

function handAfter(skeleton: PosableSkeleton, pose: typeof POSE): THREE.Vector3 {
  skeleton.applyPose(pose);
  skeleton.root.updateMatrixWorld(true);
  return skeleton.getBone("LeftHand")!.getWorldPosition(new THREE.Vector3());
}

describe("PosableSkeleton.fromReference", () => {
  const ref = buildFixture();
  const reference = referenceOf(ref.root, ref.bones);
  const expected = handAfter(new PosableSkeleton(ref.root, testConfig("ref")), POSE);

  it("changes nothing when the model is the reference rig", () => {
    const { root } = buildFixture();
    const skeleton = new PosableSkeleton(root, testConfig("same"));
    const out = skeleton.fromReference(POSE, reference);
    for (const [name, q] of Object.entries(POSE)) {
      expect(new THREE.Quaternion(...out[name]).angleTo(new THREE.Quaternion(...q))).toBeLessThan(1e-6);
    }
  });

  it("moves the hand to the same place on a rig with twisted bone axes", () => {
    const twisted = twistedRig();
    // Applied as-is, the local rotation turns the twisted arm the wrong way.
    expect(handAfter(twisted, POSE).distanceTo(expected)).toBeGreaterThan(0.05);
    expect(handAfter(twisted, twisted.fromReference(POSE, reference)).distanceTo(expected)).toBeLessThan(1e-4);
  });

  it("brings an A-pose model's arm up to the reference's rest before moving it", () => {
    // Models load in their skin bind pose; some rest with the arms angled down.
    const { root, bones } = buildFixture();
    bones.get("LeftArm")!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 4);
    root.updateMatrixWorld(true);
    const aPose = new PosableSkeleton(root, testConfig("a-pose"));
    expect(handAfter(aPose, POSE).distanceTo(expected)).toBeGreaterThan(0.05);
    expect(handAfter(aPose, aPose.fromReference(POSE, reference)).distanceTo(expected)).toBeLessThan(1e-4);
  });
});
