// Every common rig convention must resolve onto the contract without help.
// Skeletons here mirror what each tool actually exports, including the bones
// that trip a naive matcher: twist/roll deform bones, IK targets, metacarpals,
// an extra root above the pelvis, and 2-5 spine bones.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { retargetSkeleton } from "../Retargeter";

type Side = "Left" | "Right";
const LIMBS = ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"] as const;
type Limb = (typeof LIMBS)[number];
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const;
type Finger = (typeof FINGERS)[number];

interface Convention {
  root?: string;
  hips: string;
  /** Bone between hips and the thighs (DAZ "pelvis", CC "CC_Base_Pelvis"). */
  legParent?: string;
  spine: string[];
  neck: string[];
  head: string;
  limb: (side: Side, limb: Limb) => string;
  finger: (side: Side, finger: Finger, segment: number) => string;
  metacarpal?: (side: Side, finger: Finger) => string | null;
  /** Child of a limb bone that must not be picked: twist, IK, corrective. */
  extras?: (side: Side) => Array<[parentLimb: Limb, name: string]>;
  rootExtras?: string[];
  /** Helper bones under the chest, placed above the neck (e.g. OpenPose markers). */
  chestExtras?: string[];
  /** 3ds Max Biped wiring: thighs hang off the first spine bone... */
  legsOnSpine?: boolean;
  /** ...and the clavicles off the neck. */
  shouldersOnNeck?: boolean;
}

const X: Record<Limb, [number, number, number]> = {
  Shoulder: [0.05, 1.42, 0], Arm: [0.19, 1.42, 0], ForeArm: [0.47, 1.42, 0], Hand: [0.72, 1.42, 0],
  UpLeg: [0.09, 0.93, 0], Leg: [0.09, 0.53, 0], Foot: [0.09, 0.12, 0], ToeBase: [0.09, 0.03, 0.14],
};

function build(c: Convention): { root: THREE.Object3D; expected: Map<string, string> } {
  const scene = new THREE.Group();
  const expected = new Map<string, string>();
  const add = (name: string, parent: THREE.Object3D, world: [number, number, number]): THREE.Bone => {
    const bone = new THREE.Bone();
    bone.name = name;
    parent.add(bone);
    parent.updateMatrixWorld(true);
    bone.position.copy(parent.worldToLocal(new THREE.Vector3(...world)));
    bone.updateMatrixWorld(true);
    return bone;
  };
  let top: THREE.Object3D = scene;
  if (c.root) top = add(c.root, scene, [0, 0, 0]);
  for (const extra of c.rootExtras ?? []) add(extra, top, [0.3, 0.5, 0]);
  const hips = add(c.hips, top, [0, 0.95, 0]);
  expected.set("Hips", c.hips);
  const legParent = c.legParent ? add(c.legParent, hips, [0, 0.9, 0]) : hips;

  let prev: THREE.Bone = hips;
  const spineBones = c.spine.map((name, i) => {
    prev = add(name, prev, [0, 1.02 + (0.32 * i) / Math.max(1, c.spine.length - 1), 0]);
    return prev;
  });
  const chest = prev;
  expected.set("Spine", c.spine[0]);
  expected.set("Spine1", c.spine[Math.floor((c.spine.length - 1) / 2)]);
  expected.set("Spine2", c.spine[c.spine.length - 1]);

  for (const extra of c.chestExtras ?? []) add(`${extra}_child`, add(extra, chest, [0, 1.6, 0.05]), [0, 1.7, 0.05]);
  let up: THREE.Bone = chest;
  const neckBones = c.neck.map((name, i) => (up = add(name, up, [0, 1.45 + 0.04 * i, 0])));
  const head = add(c.head, up, [0, 1.56, 0]);
  add(`${c.head}_end`, head, [0, 1.75, 0]);
  expected.set("Neck", c.neck[0]);
  expected.set("Head", c.head);

  for (const side of ["Left", "Right"] as const) {
    const sx = side === "Left" ? 1 : -1;
    const at = (l: Limb): [number, number, number] => [X[l][0] * sx, X[l][1], X[l][2]];
    const made = new Map<Limb, THREE.Bone>();
    const chainOf = (limbs: Limb[], parent: THREE.Bone): void => {
      let p = parent;
      for (const l of limbs) {
        p = add(c.limb(side, l), p, at(l));
        made.set(l, p);
        expected.set(side + l, c.limb(side, l));
      }
    };
    chainOf(["Shoulder", "Arm", "ForeArm", "Hand"], c.shouldersOnNeck ? neckBones[0] : chest);
    chainOf(["UpLeg", "Leg", "Foot", "ToeBase"], c.legsOnSpine ? spineBones[0] : (legParent as THREE.Bone));
    for (const [limb, name] of c.extras?.(side) ?? []) {
      const p = made.get(limb)!;
      add(name, p, at(limb).map((v, i) => v + (i === 0 ? 0.05 * sx : 0)) as [number, number, number]);
    }
    FINGERS.forEach((finger, fi) => {
      let p = made.get("Hand")!;
      const z = (fi - 2) * 0.02;
      const meta = c.metacarpal?.(side, finger);
      if (meta) p = add(meta, p, [sx * 0.76, 1.42, z]);
      for (let seg = 1; seg <= 3; seg += 1) {
        const name = c.finger(side, finger, seg);
        p = add(name, p, [sx * (0.78 + 0.025 * seg), 1.42, z]);
        expected.set(`${side}Hand${finger}${seg}`, name);
      }
    });
  }
  return { root: scene, expected };
}

const ue = (s: Side): string => (s === "Left" ? "l" : "r");
const UE_LIMB: Record<Limb, string> = {
  Shoulder: "clavicle", Arm: "upperarm", ForeArm: "lowerarm", Hand: "hand",
  UpLeg: "thigh", Leg: "calf", Foot: "foot", ToeBase: "ball",
};
const UE_FINGER: Record<Finger, string> = { Thumb: "thumb", Index: "index", Middle: "middle", Ring: "ring", Pinky: "pinky" };

const CONVENTIONS: Record<string, Convention> = {
  "Unreal 4 mannequin": {
    root: "root",
    rootExtras: ["ik_foot_root", "ik_hand_root"],
    hips: "pelvis",
    spine: ["spine_01", "spine_02", "spine_03"],
    neck: ["neck_01"],
    head: "head",
    limb: (s, l) => `${UE_LIMB[l]}_${ue(s)}`,
    finger: (s, f, n) => `${UE_FINGER[f]}_0${n}_${ue(s)}`,
    extras: (s) => [["Arm", `upperarm_twist_01_${ue(s)}`], ["ForeArm", `lowerarm_twist_01_${ue(s)}`], ["UpLeg", `thigh_twist_01_${ue(s)}`]],
  },
  "Unreal 5 Manny": {
    root: "root",
    hips: "pelvis",
    spine: ["spine_01", "spine_02", "spine_03", "spine_04", "spine_05"],
    neck: ["neck_01", "neck_02"],
    head: "head",
    limb: (s, l) => `${UE_LIMB[l]}_${ue(s)}`,
    finger: (s, f, n) => `${UE_FINGER[f]}_0${n}_${ue(s)}`,
    metacarpal: (s, f) => (f === "Thumb" ? null : `${UE_FINGER[f]}_metacarpal_${ue(s)}`),
    extras: (s) => [["Arm", `upperarm_twist_01_${ue(s)}`], ["Arm", `upperarm_correctiveRoot_${ue(s)}`], ["Leg", `calf_twist_02_${ue(s)}`]],
  },
  "Blender Rigify (DEF)": {
    hips: "DEF-spine",
    spine: ["DEF-spine.001", "DEF-spine.002", "DEF-spine.003"],
    neck: ["DEF-spine.004", "DEF-spine.005"],
    head: "DEF-spine.006",
    limb: (s, l) => `DEF-${({ Shoulder: "shoulder", Arm: "upper_arm", ForeArm: "forearm", Hand: "hand", UpLeg: "thigh", Leg: "shin", Foot: "foot", ToeBase: "toe" } as const)[l]}.${s[0]}`,
    finger: (s, f, n) => `DEF-${f === "Thumb" ? "thumb" : `f_${f.toLowerCase()}`}.0${n}.${s[0]}`,
    metacarpal: (s, f) => (f === "Thumb" ? null : `DEF-palm.0${FINGERS.indexOf(f)}.${s[0]}`),
    extras: (s) => [["Arm", `DEF-upper_arm.${s[0]}.001`], ["UpLeg", `DEF-thigh.${s[0]}.001`], ["Leg", `DEF-pelvis.${s[0]}`]],
  },
  "VRM (VRoid)": {
    root: "Root",
    hips: "J_Bip_C_Hips",
    spine: ["J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest"],
    neck: ["J_Bip_C_Neck"],
    head: "J_Bip_C_Head",
    limb: (s, l) => `J_Bip_${s[0]}_${({ Shoulder: "Shoulder", Arm: "UpperArm", ForeArm: "LowerArm", Hand: "Hand", UpLeg: "UpperLeg", Leg: "LowerLeg", Foot: "Foot", ToeBase: "ToeBase" } as const)[l]}`,
    finger: (s, f, n) => `J_Bip_${s[0]}_${f === "Pinky" ? "Little" : f}${n}`,
  },
  "DAZ Genesis 8": {
    hips: "hip",
    legParent: "pelvis",
    spine: ["abdomenLower", "abdomenUpper", "chestLower", "chestUpper"],
    neck: ["neckLower", "neckUpper"],
    head: "head",
    limb: (s, l) => `${s[0].toLowerCase()}${({ Shoulder: "Collar", Arm: "ShldrBend", ForeArm: "ForearmBend", Hand: "Hand", UpLeg: "ThighBend", Leg: "Shin", Foot: "Foot", ToeBase: "Toe" } as const)[l]}`,
    finger: (s, f, n) => `${s[0].toLowerCase()}${f === "Middle" ? "Mid" : f}${n}`,
    metacarpal: (s, f) => (f === "Thumb" ? null : `${s[0].toLowerCase()}Carpal${FINGERS.indexOf(f)}`),
    extras: (s) => [["Arm", `${s[0].toLowerCase()}ShldrTwist`], ["ForeArm", `${s[0].toLowerCase()}ForearmTwist`], ["UpLeg", `${s[0].toLowerCase()}ThighTwist`], ["Foot", `${s[0].toLowerCase()}Metatarsals`]],
  },
  "Character Creator 4": {
    root: "CC_Base_BoneRoot",
    hips: "CC_Base_Hip",
    legParent: "CC_Base_Pelvis",
    spine: ["CC_Base_Waist", "CC_Base_Spine01", "CC_Base_Spine02"],
    neck: ["CC_Base_NeckTwist01", "CC_Base_NeckTwist02"],
    head: "CC_Base_Head",
    limb: (s, l) => `CC_Base_${s[0]}_${({ Shoulder: "Clavicle", Arm: "Upperarm", ForeArm: "Forearm", Hand: "Hand", UpLeg: "Thigh", Leg: "Calf", Foot: "Foot", ToeBase: "ToeBase" } as const)[l]}`,
    finger: (s, f, n) => `CC_Base_${s[0]}_${f === "Middle" ? "Mid" : f}${n}`,
    extras: (s) => [["Arm", `CC_Base_${s[0]}_UpperarmTwist01`], ["ForeArm", `CC_Base_${s[0]}_ForearmTwist01`]],
  },
  "Unity humanoid": {
    hips: "Hips",
    spine: ["Spine", "Chest", "UpperChest"],
    neck: ["Neck"],
    head: "Head",
    limb: (s, l) => s + ({ Shoulder: "Shoulder", Arm: "UpperArm", ForeArm: "LowerArm", Hand: "Hand", UpLeg: "UpperLeg", Leg: "LowerLeg", Foot: "Foot", ToeBase: "Toes" } as const)[l],
    finger: (s, f, n) => `${s}${f === "Pinky" ? "Little" : f}${f === "Thumb" ? ["Metacarpal", "Proximal", "Distal"][n - 1] : ["Proximal", "Intermediate", "Distal"][n - 1]}`,
  },
  "Mixamo with IK targets": {
    hips: "mixamorig:Hips",
    spine: ["mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2"],
    neck: ["mixamorig:Neck"],
    head: "mixamorig:Head",
    limb: (s, l) => `mixamorig:${s}${l}`,
    finger: (s, f, n) => `mixamorig:${s}Hand${f}${n}`,
    extras: (s) => [["Hand", `mixamorig:${s}Hand_IKTarget`], ["Foot", `mixamorig:${s}Foot_IKTarget`]],
  },
  "3ds Max Biped": {
    root: "Bip01",
    hips: "Bip01 Pelvis",
    spine: ["Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2"],
    neck: ["Bip01 Neck"],
    head: "Bip01 Head",
    legsOnSpine: true,
    shouldersOnNeck: true,
    limb: (s, l) => `Bip01 ${s[0]} ${({ Shoulder: "Clavicle", Arm: "UpperArm", ForeArm: "Forearm", Hand: "Hand", UpLeg: "Thigh", Leg: "Calf", Foot: "Foot", ToeBase: "Toe0" } as const)[l]}`,
    // Finger<n> is the finger (0 thumb .. 4 pinky); a trailing digit is the segment.
    finger: (s, f, n) => `Bip01 ${s[0]} Finger${FINGERS.indexOf(f)}${n === 1 ? "" : n - 1}`,
    extras: (s) => [["Hand", `Bip01 ${s[0]} Hand Nub`], ["Foot", `Bip01 ${s[0]} Toe0Nub`]],
  },
  "Mixamo with OpenPose marker bones": {
    hips: "mixamorigHips",
    spine: ["mixamorigSpine", "mixamorigSpine1", "mixamorigSpine2"],
    neck: ["mixamorigNeck"],
    head: "mixamorigHead",
    limb: (s, l) => `mixamorig${s}${l}`,
    finger: (s, f, n) => `mixamorig${s}Hand${f}${n}`,
    chestExtras: ["mixamorigNeckBaseOP"],
  },
};

describe("retargetSkeleton resolves every common rig convention", () => {
  for (const [label, convention] of Object.entries(CONVENTIONS)) {
    it(label, () => {
      const { root, expected } = build(convention);
      const result = retargetSkeleton(root, { bindFingers: true });
      const wrong = [...expected]
        .filter(([contract, source]) => result.matches.get(contract)?.bone.name !== source)
        .map(([contract, source]) => `${contract}: want ${source}, got ${result.matches.get(contract)?.bone.name ?? "-"}`);
      expect(wrong).toEqual([]);
      expect(result.ok).toBe(true);
    });
  }
});
