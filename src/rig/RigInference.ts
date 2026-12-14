// Find the humanoid joints in a rig whatever its naming convention.
//
// The alias table in Retargeter knows Mixamo plus a few synonyms. Real uploads
// arrive from Unreal (upperarm_l, spine_01), Blender/Rigify (DEF-upper_arm.L),
// VRM (J_Bip_L_UpperArm), DAZ (lShldrBend), Character Creator
// (CC_Base_L_Upperarm) and Unity-style humanoids (LeftUpperArm). Two ideas
// cover all of them:
//
//   1. Names are tokenised (camelCase, separators, digits) so side and body
//      part are read the same way in every convention. Twist, IK, control and
//      end bones are rejected outright so they never stand in for a joint.
//   2. The trunk is found by structure, not name: Hips is the bone both legs
//      and both arms hang from, Spine2 is where the arms meet, the spine is the
//      chain between them, and the neck/head climb up from Spine2. Spine counts
//      differ between rigs (3 Mixamo, 4 DAZ, 5 Unreal 5), so naming them is
//      hopeless; their place in the tree is not.

import * as THREE from "three";

type Side = "Left" | "Right";

export interface ParsedBone {
  side: Side | null;
  /** Contract limb suffix: Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase. */
  limb?: string;
  /** Contract finger family: Thumb, Index, Middle, Ring, Pinky. */
  finger?: string;
  head?: boolean;
}

const LIMB_PARTS: Readonly<Record<string, string>> = {
  shoulder: "Shoulder",
  clavicle: "Shoulder",
  clav: "Shoulder",
  collar: "Shoulder",
  collarbone: "Shoulder",
  arm: "Arm",
  upperarm: "Arm",
  uparm: "Arm",
  shldr: "Arm", // DAZ: lShldrBend is the upper arm; lCollar is the clavicle.
  forearm: "ForeArm",
  lowerarm: "ForeArm",
  loarm: "ForeArm",
  elbow: "ForeArm",
  hand: "Hand",
  wrist: "Hand",
  upleg: "UpLeg",
  upperleg: "UpLeg",
  thigh: "UpLeg",
  leg: "Leg",
  lowerleg: "Leg",
  loleg: "Leg",
  calf: "Leg",
  shin: "Leg",
  knee: "Leg",
  foot: "Foot",
  ankle: "Foot",
  toe: "ToeBase",
  toes: "ToeBase",
  toebase: "ToeBase",
  ball: "ToeBase",
};

const FINGERS: Readonly<Record<string, string>> = {
  thumb: "Thumb",
  index: "Index",
  pointer: "Index",
  middle: "Middle",
  mid: "Middle",
  ring: "Ring",
  pinky: "Pinky",
  pinkie: "Pinky",
  little: "Pinky",
};

/** 3ds Max Biped numbers its fingers: "Finger0" is the thumb, "Finger4" the pinky. */
const BIPED_FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

/** Names the root of the trunk goes by. */
const PELVIS = new Set(["pelvis", "hips", "hip"]);

/** Words that carry no joint meaning in any convention. */
const FILLER = new Set([
  "mixamorig", "armature", "rig", "bip", "j", "c", "cc", "base", "def", "deform",
  "b", "bn", "bone", "jnt", "joint", "sk", "bind", "bend", "f", "finger",
  "proximal", "intermediate", "distal", "metacarpal",
]);

/** Control, IK and leaf helpers: never a joint to pose. */
const CONTROL = new Set([
  "ik", "fk", "iktarget", "target", "pole", "ctrl", "ctl", "con", "mch", "org",
  "tweak", "helper", "corrective", "end", "nub", "tip", "weapon", "prop",
  "attach", "socket", "dummy", "null", "aux",
]);

/** Deform extras that sit on a joint but are not the joint. */
const EXTRA = new Set(["twist", "roll", "palm", "carpal", "metatarsal", "metatarsals", "share"]);

export function tokens(name: string): string[] {
  return name
    .replace(/^.*[:|]/, "")
    .replace(/^mixamorig\d*/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .replace(/(\d)([A-Za-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[\s_.\-]+/)
    .filter(Boolean)
    .flatMap((t) => {
      const side = /^(left|right)(.+)$/.exec(t);
      return side ? [side[1], side[2]] : [t];
    });
}

/** A bone's name with side, filler and numbers stripped: "Bip01 Pelvis" -> "pelvis". */
function namePart(name: string): string {
  return tokens(name)
    .filter((x) => !FILLER.has(x) && !/^\d+$/.test(x) && !["l", "r", "left", "right"].includes(x))
    .join("");
}

/** True for IK targets, controls and end/nub leaves. */
export function isControlBone(name: string): boolean {
  return tokens(name).some((t) => CONTROL.has(t));
}

export function parseBoneName(name: string): ParsedBone | null {
  const t = tokens(name);
  if (t.some((x) => CONTROL.has(x) || EXTRA.has(x))) return null;
  let side: Side | null = null;
  const rest: string[] = [];
  for (const x of t) {
    if (x === "l" || x === "left") side ??= "Left";
    else if (x === "r" || x === "right") side ??= "Right";
    else if (!FILLER.has(x) && !/^\d+$/.test(x)) rest.push(x);
  }
  // Biped: "Finger<n>" with the finger in the first digit and the segment after it.
  const after = t[t.indexOf("finger") + 1];
  const finger =
    rest.map((x) => FINGERS[x]).find(Boolean) ??
    (t.includes("finger") && after && /^\d+$/.test(after) ? BIPED_FINGERS[Number(after[0])] : undefined);
  // A metacarpal is only a posed joint for the thumb (its first segment).
  if (t.includes("metacarpal") && finger !== "Thumb") return null;
  if (finger) return side ? { side, finger } : null;
  const part = rest.join("");
  if (part === "head") return { side: null, head: true };
  const limb = LIMB_PARTS[part];
  return limb && side ? { side, limb } : null;
}

function isAncestorOrSelf(ancestor: THREE.Object3D, node: THREE.Object3D): boolean {
  for (let n: THREE.Object3D | null = node; n; n = n.parent) if (n === ancestor) return true;
  return false;
}

function commonAncestor(nodes: THREE.Object3D[]): THREE.Bone | null {
  for (let n: THREE.Object3D | null = nodes[0]; n; n = n.parent) {
    if (nodes.every((other) => isAncestorOrSelf(n!, other))) {
      return n instanceof THREE.Bone ? n : null;
    }
  }
  return null;
}

/** Bones strictly below `from` down to and including `to`, root-first. */
function chainBetween(from: THREE.Bone, to: THREE.Bone): THREE.Bone[] {
  const out: THREE.Bone[] = [];
  for (let n: THREE.Object3D | null = to; n && n !== from; n = n.parent) {
    if (n instanceof THREE.Bone) out.unshift(n);
  }
  return out;
}

function leadsToHead(bone: THREE.Bone): boolean {
  let found = false;
  bone.traverse((o) => {
    if (!found && o instanceof THREE.Bone && parseBoneName(o.name)?.head) found = true;
  });
  return found;
}

/**
 * Climb from the chest through the neck. Each step takes the branch that
 * reaches a bone named "head" (so marker/helper bones beside the neck lose),
 * else the highest non-limb child.
 */
function neckChain(chest: THREE.Bone, limbs: THREE.Bone[]): THREE.Bone[] {
  const out: THREE.Bone[] = [];
  const y = new THREE.Vector3();
  let cur: THREE.Bone = chest;
  for (let guard = 0; guard < 12; guard += 1) {
    let best: THREE.Bone | null = null;
    let bestScore = -Infinity;
    for (const c of cur.children) {
      if (!(c instanceof THREE.Bone) || isControlBone(c.name)) continue;
      if (limbs.some((l) => isAncestorOrSelf(c, l))) continue;
      const score = c.getWorldPosition(y).y + (leadsToHead(c) ? 1e3 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    out.push(best);
    cur = best;
  }
  return out;
}

/** Contract name -> bone for every joint the rig's names and shape reveal. */
export function inferRig(bones: readonly THREE.Bone[]): Map<string, THREE.Bone> {
  const out = new Map<string, THREE.Bone>();
  const depth = (b: THREE.Object3D): number => {
    let d = 0;
    for (let p = b.parent; p; p = p.parent) d += 1;
    return d;
  };
  const parsed = bones
    .map((bone) => ({ bone, p: parseBoneName(bone.name), d: depth(bone) }))
    .filter((x): x is { bone: THREE.Bone; p: ParsedBone; d: number } => x.p !== null)
    .sort((a, b) => a.d - b.d);

  // Limbs: the shallowest match wins, so a split upper arm (Rigify .001) or a
  // duplicated deform bone resolves to the joint nearest the body.
  for (const { bone, p } of parsed) {
    if (p.limb && p.side && !out.has(p.side + p.limb)) out.set(p.side + p.limb, bone);
  }

  // Fingers: segments numbered by depth, not by name, because conventions
  // count from 0, 1, or by proximal/intermediate/distal.
  const segments = new Map<string, number>();
  for (const { bone, p } of parsed) {
    if (!p.finger || !p.side) continue;
    const hand = out.get(`${p.side}Hand`);
    if (hand && !isAncestorOrSelf(hand, bone)) continue;
    const key = `${p.side}Hand${p.finger}`;
    const n = (segments.get(key) ?? 0) + 1;
    if (n > 4) continue;
    segments.set(key, n);
    out.set(`${key}${n}`, bone);
  }

  const lLeg = out.get("LeftUpLeg");
  const rLeg = out.get("RightUpLeg");
  const lTop = out.get("LeftShoulder") ?? out.get("LeftArm");
  const rTop = out.get("RightShoulder") ?? out.get("RightArm");
  if (!lLeg || !rLeg || !lTop || !rTop) return out;

  let hips = commonAncestor([lLeg, rLeg, lTop, rTop]);
  // Biped hangs the thighs off its first spine bone; the pelvis sits above.
  for (let p = hips?.parent; p instanceof THREE.Bone; p = p.parent) {
    if (PELVIS.has(namePart(p.name))) {
      hips = p;
      break;
    }
  }
  let chest = commonAncestor([lTop, rTop]);
  // Biped also hangs the clavicles off the neck: the chest is the bone below.
  const neckRoot =
    chest && namePart(chest.name) === "neck" && chest.parent instanceof THREE.Bone ? chest : null;
  if (neckRoot) chest = neckRoot.parent as THREE.Bone;
  if (!hips || !chest || hips === chest || !isAncestorOrSelf(hips, chest)) return out;
  out.set("Hips", hips);

  const spine = chainBetween(hips, chest);
  if (spine.length >= 3) {
    out.set("Spine", spine[0]);
    out.set("Spine1", spine[Math.floor((spine.length - 1) / 2)]);
    out.set("Spine2", spine[spine.length - 1]);
  }

  const neck = neckRoot
    ? [neckRoot, ...neckChain(neckRoot, [lTop, rTop])]
    : neckChain(chest, [lTop, rTop]);
  const named = neck.findIndex((b) => parseBoneName(b.name)?.head);
  const headAt = named >= 0 ? named : neck.length - 1;
  if (headAt >= 1) {
    out.set("Neck", neck[0]);
    out.set("Head", neck[headAt]);
  }
  return out;
}
