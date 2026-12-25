// Pins: hold a hand or foot to another joint or a prop.
//
// The limb bends to keep the hand or foot at the same spot on its target, so a
// hand stays on a hip or a sword while the rest of the figure is posed.
//
//   1. Cycles are rejected at *creation* time, with a message. A cycle found
//      later, during the per-frame pass, is already inside the hot loop.
//   2. The pass walks pins in dependency order, so a chain of them resolves in
//      one sweep.

import * as THREE from "three";
import { IK_CHAINS } from "../rig/RigContract";
import { jointLabel } from "./jointLabels";

/** The hand or foot whose limb moves this bone, or null for the trunk and head. */
export function limbOf(bone: string): string | null {
  const [, side] = /^(Left|Right)ToeBase$/.exec(bone) ?? [];
  if (side) return `${side}Foot`;
  return Object.keys(IK_CHAINS).find((end) => IK_CHAINS[end].includes(bone) || bone.startsWith(end)) ?? null;
}

export type AnchorKind = "bone" | "prop";

/** One end of an anchor. */
export type AnchorTarget =
  | { kind: "bone"; name: string }
  | { kind: "prop"; id: string };

export interface Anchor {
  id: string;
  /** The placed figure this pin belongs to. */
  figure: string;
  /** The hand or foot that is held. */
  bone: string;
  target: AnchorTarget;
  /** Where on the target it is held, in the target's local space. */
  offset: [number, number, number];
}

export interface AnchorRejection {
  ok: false;
  reason: string;
}

/**
 * Validate an anchor before it is created.
 *
 * A self-anchor and a cycle are both rejected with a message rather than being
 * stored and discovered later, because the per-frame pass has no safe way to
 * recover once one is in the chain.
 */
export function validateAnchor(
  anchor: Anchor,
  existing: readonly Anchor[],
): { ok: true } | AnchorRejection {
  if (anchor.bone.trim() === "") {
    return { ok: false, reason: "Pick a joint to pin." };
  }
  if (!IK_CHAINS[anchor.bone]) return { ok: false, reason: "Only hands and feet can be pinned." };
  if (anchor.target.kind === "bone" && anchor.target.name === anchor.bone) {
    return {
      ok: false,
      reason: `The ${jointLabel(anchor.bone).toLowerCase()} cannot be pinned to itself.`,
    };
  }
  // The limb moves its own joints to reach, so it would chase them forever.
  if (anchor.target.kind === "bone" && limbOf(anchor.target.name) === anchor.bone) {
    return { ok: false, reason: "Pick a joint outside the limb you are pinning." };
  }

  // Build the graph and walk it from the new anchor's bone. Reaching the new
  // anchor's own bone again means the new edge closes a loop.
  const graph = new Map<string, string[]>();
  const addEdge = (from: string, to: string): void => {
    const list = graph.get(from) ?? [];
    list.push(to);
    graph.set(from, list);
  };
  for (const other of existing) {
    if (other.figure !== anchor.figure) continue;
    if (other.bone === anchor.bone) continue; // replaced, not added
    if (other.target.kind !== "bone") continue; // props are never in the chain
    addEdge(other.bone, limbOf(other.target.name) ?? other.target.name);
  }
  if (anchor.target.kind === "bone") {
    addEdge(anchor.bone, limbOf(anchor.target.name) ?? anchor.target.name);
  }

  const seen = new Set<string>([anchor.bone]);
  const stack = [anchor.bone];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const next of graph.get(current) ?? []) {
      if (next === anchor.bone) {
        return {
          ok: false,
          reason: "Those two would hold each other. Remove the other pin first.",
        };
      }
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return { ok: true };
}

/** Merge an anchor into a list, replacing one with the same id. */
export function upsertAnchor(
  anchors: readonly Anchor[],
  anchor: Anchor,
): Anchor[] {
  return [...anchors.filter((a) => a.id !== anchor.id), anchor];
}

export function removeAnchor(
  anchors: readonly Anchor[],
  id: string,
): Anchor[] {
  return anchors.filter((a) => a.id !== id);
}

/**
 * Order anchors so every bone-to-bone anchor is evaluated after whatever it
 * depends on.
 *
 * A prop target has no ordering constraint. The result is a topological order
 * of the bone-to-bone edges only, which is enough because cycles were rejected
 * at creation time and so a cycle cannot exist here.
 */
export function orderAnchors(anchors: readonly Anchor[]): Anchor[] {
  const byBone = new Map<string, string>();
  for (const a of anchors) {
    if (a.target.kind === "bone") byBone.set(a.bone, limbOf(a.target.name) ?? a.target.name);
  }

  const ordered: Anchor[] = [];
  const placed = new Set<string>();
  const remaining = [...anchors];

  // Depth of each bone in the bone-to-bone graph, so a dependency always has a
  // smaller depth and therefore sorts earlier.
  const depthOf = (bone: string, guard = 0): number => {
    const parent = byBone.get(bone);
    // The guard is belt-and-braces: cycles are rejected at creation, but this
    // must not loop if one is somehow reintroduced from storage.
    if (!parent || guard > 64) return 0;
    return 1 + depthOf(parent, guard + 1);
  };

  const sorted = [...remaining].sort(
    (a, b) => depthOf(a.bone) - depthOf(b.bone),
  );
  for (const anchor of sorted) {
    ordered.push(anchor);
    placed.add(anchor.bone);
  }
  return ordered;
}

/**
 * Resolve one anchor's target world position.
 *
 * Returns null when the target is not in the scene, so a deleted prop drops
 * the anchor rather than pinning the bone to the origin.
 */
export function resolveAnchorTarget(
  anchor: Anchor,
  bones: ReadonlyMap<string, THREE.Bone>,
  props: ReadonlyMap<string, THREE.Object3D>,
  scratch: THREE.Vector3,
): THREE.Vector3 | null {
  if (anchor.target.kind === "bone") {
    const bone = bones.get(anchor.target.name);
    if (!bone) return null;
    bone.updateWorldMatrix(true, false);
    return bone.localToWorld(scratch.fromArray(anchor.offset));
  }
  const prop = props.get(anchor.target.id);
  if (!prop) return null;
  prop.updateWorldMatrix(true, false);
  return prop.localToWorld(scratch.fromArray(anchor.offset));
}
