import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { PosableSkeleton } from "../PosableSkeleton";
import { makeSkeleton } from "./posingFixtures";
import {
  limbOf,
  orderAnchors,
  removeAnchor,
  resolveAnchorTarget,
  upsertAnchor,
  validateAnchor,
  type Anchor,
} from "../Anchors";

/**
 * Pins.
 *
 * The failures that matter do not throw: two limbs holding each other hang or
 * tremble, a deleted prop drags a hand to the world origin, and moving a joint
 * instead of bending its limb tears the hand off the arm.
 */

const toBone = (bone: string, target: string, offset: [number, number, number] = [0, 0, 0]): Anchor => ({
  id: `fig:${bone}`,
  figure: "fig",
  bone,
  target: { kind: "bone", name: target },
  offset,
});
const toProp = (bone: string, id: string, offset: [number, number, number] = [0, 0, 0]): Anchor => ({
  ...toBone(bone, ""),
  target: { kind: "prop", id },
  offset,
});
const at = (sk: PosableSkeleton, bone: string): THREE.Vector3 => sk.getWorldPosition(bone, new THREE.Vector3())!;

describe("validateAnchor", () => {
  it("accepts a hand on the head, the other arm or a prop", () => {
    for (const pin of [toBone("LeftHand", "Head"), toBone("LeftHand", "RightForeArm"), toProp("LeftFoot", "chair")]) {
      expect(validateAnchor(pin, [])).toEqual({ ok: true });
    }
  });

  it("rejects joints that are not a hand or foot", () => {
    for (const bone of ["  ", "Head", "LeftForeArm"]) {
      expect(validateAnchor(toBone(bone, "Hips"), []).ok, bone).toBe(false);
    }
  });

  it("rejects a target on the same limb, which it would chase forever", () => {
    for (const target of ["LeftHand", "LeftForeArm", "LeftHandIndex1"]) {
      expect(validateAnchor(toBone("LeftHand", target), []).ok, target).toBe(false);
    }
    expect(validateAnchor(toBone("LeftFoot", "LeftToeBase"), []).ok).toBe(false);
  });

  it("rejects limbs that would hold each other, whichever joints are named", () => {
    const existing = [toBone("LeftHand", "RightForeArm")];
    expect(validateAnchor(toBone("RightHand", "LeftArm"), existing).ok).toBe(false);
    const chain = [toBone("LeftHand", "RightHand"), toBone("RightHand", "LeftLeg")];
    expect(validateAnchor(toBone("LeftFoot", "LeftForeArm"), chain).ok).toBe(false);
  });

  it("ignores pins on other figures and the pin being replaced", () => {
    const elsewhere = [{ ...toBone("LeftHand", "RightHand"), figure: "other" }];
    expect(validateAnchor(toBone("RightHand", "LeftHand"), elsewhere)).toEqual({ ok: true });
    expect(validateAnchor(toBone("LeftHand", "Head"), [toBone("LeftHand", "RightHand")])).toEqual({ ok: true });
  });
});

describe("limbOf and orderAnchors", () => {
  it("maps a joint to the hand or foot that moves it", () => {
    expect(["LeftArm", "RightHandThumb2", "LeftToeBase", "Spine2"].map(limbOf)).toEqual(["LeftHand", "RightHand", "LeftFoot", null]);
  });

  it("solves a limb after the limb it is held to", () => {
    const pins = [toBone("LeftHand", "RightForeArm"), toBone("RightHand", "Head")];
    expect(orderAnchors(pins).map((pin) => pin.bone)).toEqual(["RightHand", "LeftHand"]);
  });

  it("terminates if a cycle slips through", () => {
    expect(orderAnchors([toBone("LeftHand", "RightHand"), toBone("RightHand", "LeftHand")])).toHaveLength(2);
  });
});

describe("resolveAnchorTarget", () => {
  it("applies the offset in the target's own space", () => {
    const prop = new THREE.Object3D();
    prop.position.set(1, 0, 0);
    prop.rotation.y = Math.PI / 2;
    const goal = resolveAnchorTarget(toProp("LeftHand", "p", [0, 0, 1]), new Map(), new Map([["p", prop]]), new THREE.Vector3())!;
    expect(goal.distanceTo(new THREE.Vector3(2, 0, 0))).toBeLessThan(1e-6);
  });

  it("returns null for a deleted prop rather than the world origin", () => {
    expect(resolveAnchorTarget(toProp("LeftHand", "gone"), new Map(), new Map(), new THREE.Vector3())).toBeNull();
  });
});

describe("applyAnchors, the per-frame pass", () => {
  const reach = new THREE.Vector3(0.3, 1.35, 0.15);

  it("bends the arm to a prop and follows it, without stretching any bone", () => {
    const sk = makeSkeleton();
    const length = () => at(sk, "LeftForeArm").distanceTo(at(sk, "LeftHand"));
    const before = length();
    const prop = new THREE.Object3D();
    const props = new Map([["cup", prop]]);
    for (const spot of [reach, new THREE.Vector3(0.35, 1.2, 0.25)]) {
      prop.position.copy(spot);
      for (let frame = 0; frame < 5; frame += 1) sk.applyAnchors([toProp("LeftHand", "cup")], props);
      expect(at(sk, "LeftHand").distanceTo(spot)).toBeLessThan(0.02);
      expect(length()).toBeCloseTo(before, 5);
    }
  });

  it("settles instead of trembling when the target is out of reach", () => {
    const sk = makeSkeleton();
    const prop = new THREE.Object3D();
    prop.position.set(5, 5, 5);
    const props = new Map([["far", prop]]);
    sk.applyAnchors([toProp("LeftHand", "far")], props);
    const first = at(sk, "LeftHand");
    sk.applyAnchors([toProp("LeftHand", "far")], props);
    expect(at(sk, "LeftHand").distanceTo(first)).toBeLessThan(1e-9);
  });

  it("puts the bend in the authored pose, so it is saved and undone", () => {
    const sk = makeSkeleton();
    const prop = new THREE.Object3D();
    prop.position.copy(reach);
    sk.applyAnchors([toProp("LeftHand", "cup")], new Map([["cup", prop]]));
    const held = at(sk, "LeftHand");
    const pose = sk.getPose();
    sk.resetPose();
    sk.applyPose(pose);
    expect(at(sk, "LeftHand").distanceTo(held)).toBeLessThan(1e-5);
  });

  it("works with limb dragging switched off", () => {
    const sk = makeSkeleton();
    sk.setIKEnabled(false);
    const prop = new THREE.Object3D();
    prop.position.copy(reach);
    expect(sk.applyAnchors([toProp("LeftHand", "cup")], new Map([["cup", prop]])).applied).toBe(1);
    expect(at(sk, "LeftHand").distanceTo(reach)).toBeLessThan(0.05);
  });

  it("skips and counts a pin whose target or joint is gone", () => {
    const sk = makeSkeleton();
    const before = at(sk, "LeftHand");
    expect(sk.applyAnchors([toProp("LeftHand", "gone"), toBone("Tail", "Hips")], new Map())).toEqual({ applied: 0, skipped: 2 });
    expect(at(sk, "LeftHand").distanceTo(before)).toBe(0);
    expect(sk.applyAnchors([], new Map())).toEqual({ applied: 0, skipped: 0 });
  });
});

describe("list helpers", () => {
  it("upserts and removes by id", () => {
    const pin = toBone("LeftHand", "Head");
    const replaced = upsertAnchor([pin], { ...pin, offset: [1, 2, 3] });
    expect(replaced.map((p) => p.offset)).toEqual([[1, 2, 3]]);
    expect(removeAnchor(replaced, pin.id)).toHaveLength(0);
  });
});
