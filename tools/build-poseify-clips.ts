// Poseify FBX animations -> Poseify clip library.
//
// `missing stuff/animations/<modelId>/<uuid>.fbx` holds every animation once
// per character rig, so only one rig's copy is read: the rest are duplicates.
// Motion that is byte-identical after quantising is also added only once.
// Rotations are stored relative to the FBX's own rest pose, the bind-relative
// form PosableSkeleton.applyPose expects. Re-running replaces earlier output,
// except names: the FBX files have none, so the manifest's (worked out from how
// each clip moves, then checked by eye) are the only copy.
//
//   npx vite-node tools/build-poseify-clips.ts
//   npm run clips:pack -- public/vendor/mocap/clips public/vendor/mocap/clips
// The second line makes the .clip files the app loads.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clipToJson, type AnimationClip, type ReferenceRig } from "../src/anim/Clip";
import type { ClipLibrary, ClipSummary } from "../src/anim/ClipPlayer";
import { resolveContractBoneName } from "../src/rig/Retargeter";

const ROOT = join(import.meta.dirname, "..");
// Teen Fit Male: has all 2,446 animations, and its rest pose matches the app's model.
const SOURCE = join(ROOT, "missing stuff", "animations", "10");
const GIFS = join(ROOT, "missing stuff", "animations_gifs");
const MOCAP = join(ROOT, "public", "vendor", "mocap");
const MANIFEST = join(ROOT, "public", "catalog", "clips.json");
const TAG = "poseify";
const FPS = 30;

/**
 * The source rig's rest pose in character space, parents first. Shipped in the
 * manifest so playback can move each bone the same way on rigs whose bones
 * have different local axes (PosableSkeleton.fromReference).
 */
function referenceRig(root: THREE.Object3D): ReferenceRig {
  root.updateMatrixWorld(true);
  const toCharacter = root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const nameOf = new Map<THREE.Object3D, string>();
  const rig: ReferenceRig = {};
  root.traverse((o) => {
    const name = o instanceof THREE.Bone ? resolveContractBoneName(o.name) : null;
    if (!name || name in rig) return;
    let up = o.parent;
    while (up && up !== root && !nameOf.has(up)) up = up.parent;
    const q = toCharacter.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
    const at = root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    rig[name] = { parent: (up && nameOf.get(up)) ?? null, rest: [q.x, q.y, q.z, q.w], at: [at.x, at.y, at.z] };
    nameOf.set(o, name);
  });
  return rig;
}

let reference: ReferenceRig | undefined;

function convert(file: string, id: string): AnimationClip | null {
  const buf = readFileSync(file);
  const root = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
  const source = root.animations[0];
  if (!source || source.duration <= 0) return null;

  const bones = new Map<string, THREE.Bone>();
  const rest = new Map<string, THREE.Quaternion>();
  root.traverse((o) => {
    const contract = o instanceof THREE.Bone ? resolveContractBoneName(o.name) : null;
    if (contract && !bones.has(contract)) {
      bones.set(contract, o as THREE.Bone);
      rest.set(contract, (o as THREE.Bone).quaternion.clone());
    }
  });
  if (!bones.has("Hips")) return null;
  reference ??= referenceRig(root);

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(source).play();
  const frameCount = Math.max(1, Math.round(source.duration * FPS) + 1);
  const frames: AnimationClip["frames"] = [];
  const driven = new Set<string>();
  const q = new THREE.Quaternion();
  for (let i = 0; i < frameCount; i += 1) {
    mixer.setTime(Math.min(i / FPS, source.duration));
    const rotations: Record<string, [number, number, number, number]> = {};
    for (const [name, bone] of bones) {
      q.copy(rest.get(name)!).invert().multiply(bone.quaternion);
      // Bones at rest are left out: applyPose resets absent bones to bind.
      if (1 - Math.abs(q.w) < 1e-8) continue;
      rotations[name] = [q.x, q.y, q.z, q.w];
      driven.add(name);
    }
    frames.push({ rotations });
  }
  return {
    id,
    name: id,
    tags: [TAG],
    frameRate: FPS,
    frameCount,
    durationSeconds: (frameCount - 1) / FPS,
    frames,
    drivenBones: [...driven].sort(),
  };
}

const previous = JSON.parse(readFileSync(MANIFEST, "utf8")) as ClipLibrary;
const kept = previous.clips.filter((c) => !c.tags.includes(TAG));
const knownNames = new Map(previous.clips.map((c) => [c.id, c.name]));
const added: ClipSummary[] = [];
const seen = new Set<string>();
let skipped = 0;
mkdirSync(join(MOCAP, "clips"), { recursive: true });
mkdirSync(join(MOCAP, "gifs"), { recursive: true });

for (const file of readdirSync(SOURCE).filter((f) => f.endsWith(".fbx")).sort()) {
  const id = file.replace(/\.fbx$/, "");
  const clip = convert(join(SOURCE, file), id);
  if (!clip) {
    console.warn(`skip ${file}: no usable animation`);
    skipped += 1;
    continue;
  }
  const json = clipToJson(clip);
  const hash = createHash("sha1").update(json.slice(json.indexOf('"frameRate"'))).digest("hex");
  if (seen.has(hash)) {
    skipped += 1;
    continue;
  }
  seen.add(hash);
  const name = knownNames.get(id) ?? `Animation ${String(added.length + 1).padStart(4, "0")}`;
  const out = join(MOCAP, "clips", `${id}.json`);
  writeFileSync(out, json.replace(`"name":"${id}"`, `"name":"${name}"`));
  const { frames: _frames, translation: _t, drivenBones: _d, ...summary } = { ...clip, name };
  const gif = join(GIFS, `${id}.gif`);
  const thumb = existsSync(gif) ? `gifs/${id}.gif` : undefined;
  if (thumb) copyFileSync(gif, join(MOCAP, thumb));
  added.push({ ...summary, hasTranslation: false, file: `clips/${id}.json`, thumb });
  if (added.length % 200 === 0) console.log(`${added.length} converted`);
}

writeFileSync(MANIFEST, JSON.stringify({ version: 1, reference, clips: [...kept, ...added] }));
console.log(`added ${added.length}, skipped ${skipped}, kept ${kept.length} existing`);
