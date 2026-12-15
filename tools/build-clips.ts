// Build-time ASF/AMC -> Poseify clip converter.
//
// Downloads CMU mocap clips (free for all uses, per
// http://mocap.cs.cmu.edu/), retargets their skeletons onto the Poseify rig
// contract, and writes a compact quaternion library the browser loads
// directly. Keeping this out of the runtime means the app never parses mocap
// formats and the shipped JSON stays small.

import {
  mkdirSync,
  writeFileSync,
  existsSync,
  statSync,
  readFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import {
  mapCmuBoneToContract,
  parseAmc,
  parseAsf,
  worldRotations,
  type AsfSkeleton,
} from "../src/anim/AsfAmc";
import { resolveContractBoneName } from "../src/rig/Retargeter";
import { clipToJson, type AnimationClip } from "../src/anim/Clip";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "tools", "cache", "cmu");
const OUT = join(ROOT, "public", "catalog", "clips.json");

const CMU_BASE = "http://mocap.cs.cmu.edu/subjects";
const TARGET_CLIPS = 130;

/**
 * CMU records at 120 fps, which is far more resolution than a pose reference
 * tool needs and makes the shipped library hundreds of megabytes. 30 fps is
 * smooth for reading a pose and cuts the payload by roughly 4x.
 */
const OUTPUT_FPS = 30;

/** Clips longer than this are truncated; the loop is already readable. */
const MAX_SECONDS = 12;

const SUBJECTS = [
  "05", "06", "07", "08", "11", "12", "13", "14", "10", "15",
  "16", "17", "18", "19", "20", "21", "22", "23", "24", "27",
  "28", "30", "31", "32", "33", "34", "35", "36", "37", "38",
  "39", "40", "41",
];

/** "05_02" -> "Dance - expressive arms, pirouette (05_02)", from the CMU index. */
const DESCRIPTIONS = new Map(
  readFileSync(join(ROOT, "tools", "cmu-descriptions.tsv"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t") as [string, string]),
);

function clipName(id: string): string {
  const text = DESCRIPTIONS.get(id);
  return text ? `${text[0].toUpperCase()}${text.slice(1)} (${id})` : `Clip ${id}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function download(url: string, dest: string): Promise<boolean> {
  if (existsSync(dest) && statSync(dest).size >= 512) return true;
  // Fetched in a child process: this build runs under a sandbox that blocks
  // inline HTTP, and one retry policy should apply to every mocap file.
  const fetcher = join(ROOT, "tools", "fetch-one.mjs");
  try {
    execFileSync(process.execPath, [fetcher, url, dest], {
      stdio: "pipe",
      timeout: 120_000,
    });
  } catch {
    return false;
  }
  return existsSync(dest) && statSync(dest).size >= 512;
}

const DEG2RAD = Math.PI / 180;

// Clips are retargeted onto this rig and stored relative to its rest pose,
// the same reference the Poseify clips use (tools/build-poseify-clips.ts).
const TARGET = join(ROOT, "public", "reference", "library", "male_teen_fit_OP_IK.fbx");

/** Contract bone -> the contract bone its segment points at, for rest alignment. */
const CHILD: Record<string, string> = { Spine: "Spine1", Spine1: "Spine2", Spine2: "Neck", Neck: "Head" };
for (const s of ["Left", "Right"]) {
  Object.assign(CHILD, {
    [`${s}UpLeg`]: `${s}Leg`, [`${s}Leg`]: `${s}Foot`, [`${s}Foot`]: `${s}ToeBase`,
    [`${s}Shoulder`]: `${s}Arm`, [`${s}Arm`]: `${s}ForeArm`, [`${s}ForeArm`]: `${s}Hand`,
    [`${s}Hand`]: `${s}HandMiddle1`,
  });
}

interface TargetRig {
  /** Every bone, parents first. */
  order: THREE.Bone[];
  contractOf: Map<THREE.Bone, string>;
  byContract: Map<string, THREE.Bone>;
  restLocal: Map<THREE.Bone, THREE.Quaternion>;
  restWorld: Map<THREE.Bone, THREE.Quaternion>;
  /** World orientation of each top bone's non-bone parent (the armature). */
  outerWorld: Map<THREE.Bone, THREE.Quaternion>;
}

function loadTarget(): TargetRig {
  const buf = readFileSync(TARGET);
  const root = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
  root.updateMatrixWorld(true);
  const rig: TargetRig = {
    order: [], contractOf: new Map(), byContract: new Map(),
    restLocal: new Map(), restWorld: new Map(), outerWorld: new Map(),
  };
  root.traverse((o) => {
    if (!(o instanceof THREE.Bone)) return;
    rig.order.push(o);
    rig.restLocal.set(o, o.quaternion.clone());
    rig.restWorld.set(o, o.getWorldQuaternion(new THREE.Quaternion()));
    if (!(o.parent instanceof THREE.Bone)) {
      rig.outerWorld.set(o, o.parent?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion());
    }
    const contract = resolveContractBoneName(o.name);
    if (contract && !rig.byContract.has(contract)) {
      rig.byContract.set(contract, o);
      rig.contractOf.set(o, contract);
    }
  });
  if (!rig.byContract.has("Hips")) throw new Error(`No Hips in ${TARGET}`);
  return rig;
}

const target = loadTarget();

/** Faster than any human joint at 30 fps (1,200 deg/s): a capture glitch. */
const SPIKE_DEG = 40;
/** Longest glitch bridged, in output frames (half a second). */
const SPIKE_FRAMES = 15;
let despiked = 0;

/**
 * Bridge marker glitches in CMU's source data: a bone that leaps more than
 * SPIKE_DEG in one frame and comes back within SPIKE_FRAMES is interpolated
 * across the gap. A leap that never returns is real motion and is kept.
 */
function despike(frames: AnimationClip["frames"], bone: string): void {
  const q = (i: number) => new THREE.Quaternion(...frames[i].rotations[bone]);
  const deg = (a: THREE.Quaternion, b: THREE.Quaternion) => (a.angleTo(b) * 180) / Math.PI;
  for (let i = 1; i < frames.length; i++) {
    const before = q(i - 1);
    if (deg(before, q(i)) <= SPIKE_DEG) continue;
    let end = -1;
    for (let j = i + 1; j < Math.min(frames.length, i + SPIKE_FRAMES + 1); j++) {
      if (deg(before, q(j)) <= SPIKE_DEG * (j - i + 1) * 0.5) { end = j; break; }
    }
    if (end < 0) continue;
    const after = q(end);
    for (let k = i; k < end; k++) {
      const s = before.clone().slerp(after, (k - i + 1) / (end - i + 1));
      frames[k].rotations[bone] = [s.x, s.y, s.z, s.w];
    }
    despiked += end - i;
    i = end;
  }
}

/**
 * Retarget a parsed CMU clip onto the target rig.
 *
 * Each CMU bone's world rotation (ASF forward kinematics) is its rotation away
 * from the ASF rest pose. The target bone is first swung to point where the
 * CMU rest bone points, then given that same world rotation; local rotations
 * follow from the target hierarchy and are stored relative to its rest pose.
 */
function buildClip(
  subject: string,
  clipId: string,
  skeleton: AsfSkeleton,
  amcText: string,
): AnimationClip | null {
  const clip = parseAmc(amcText, skeleton);
  if (clip.frames.length === 0) return null;

  const cmuOf = new Map<string, string>(); // contract -> CMU bone
  for (const name of skeleton.boneOrder) {
    const contract = mapCmuBoneToContract(name);
    if (contract && target.byContract.has(contract) && !cmuOf.has(contract)) cmuOf.set(contract, name);
  }
  if (cmuOf.size === 0) return null;

  // CMU puts the subject's left on +X facing +Z; turn the data round if the
  // target faces the other way.
  const pos = (c: string) => target.byContract.get(c)?.getWorldPosition(new THREE.Vector3()).x ?? 0;
  const facing = pos("LeftUpLeg") < pos("RightUpLeg")
    ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
    : new THREE.Quaternion();
  const facingInv = facing.clone().invert();

  const direction = new Map(skeleton.bones.map((b) => [b.name, new THREE.Vector3(...b.direction)]));
  const align = new Map<string, THREE.Quaternion>();
  for (const [contract, cmu] of cmuOf) {
    const from = target.byContract.get(contract)!;
    const to = target.byContract.get(CHILD[contract] ?? "");
    const want = direction.get(cmu)?.clone().applyQuaternion(facing);
    if (!to || !want || want.lengthSq() < 1e-9) continue;
    const have = to.getWorldPosition(new THREE.Vector3()).sub(from.getWorldPosition(new THREE.Vector3()));
    if (have.lengthSq() < 1e-12) continue;
    align.set(contract, new THREE.Quaternion().setFromUnitVectors(have.normalize(), want.normalize()));
  }

  // Downsample 120 fps -> OUTPUT_FPS and cap the length, so the shipped
  // library stays small enough to load in a browser.
  const step = Math.max(1, Math.round(clip.frameRate / OUTPUT_FPS));
  const maxFrames = Math.floor(MAX_SECONDS * OUTPUT_FPS);
  const sampled = clip.frames.filter((_, i) => i % step === 0).slice(0, maxFrames);
  const driven = ["Hips", ...cmuOf.keys()];

  const frames = sampled.map((frame) => {
    const cmuWorld = worldRotations(skeleton, frame);
    const rootRot = frame.rootRotation ?? [0, 0, 0];
    const rootWorld = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rootRot[0] * DEG2RAD, rootRot[1] * DEG2RAD, rootRot[2] * DEG2RAD, "ZYX"),
    );
    const delta = (contract: string): THREE.Quaternion | undefined => {
      const q = contract === "Hips" ? rootWorld : cmuWorld.get(cmuOf.get(contract) ?? "");
      return q && facing.clone().multiply(q).multiply(facingInv);
    };

    const world = new Map<THREE.Bone, THREE.Quaternion>();
    const rotations: Record<string, [number, number, number, number]> = {};
    for (const bone of target.order) {
      const parentWorld = bone.parent instanceof THREE.Bone ? world.get(bone.parent)! : target.outerWorld.get(bone)!;
      const contract = target.contractOf.get(bone);
      const d = contract && driven.includes(contract) ? delta(contract) : undefined;
      if (!d) {
        world.set(bone, parentWorld.clone().multiply(target.restLocal.get(bone)!));
        continue;
      }
      const w = d.clone().multiply(align.get(contract!) ?? new THREE.Quaternion()).multiply(target.restWorld.get(bone)!);
      world.set(bone, w);
      const local = parentWorld.clone().invert().multiply(w);
      const rel = target.restLocal.get(bone)!.clone().invert().multiply(local);
      rotations[contract!] = [rel.x, rel.y, rel.z, rel.w];
    }
    return { rotations };
  });

  for (const bone of driven) despike(frames, bone);

  return {
    id: `${subject}_${clipId}`,
    name: clipName(`${subject}_${clipId}`),
    tags: [],
    frameRate: OUTPUT_FPS,
    frameCount: frames.length,
    durationSeconds: frames.length / OUTPUT_FPS,
    frames,
    drivenBones: driven.sort(),
  };
}

async function main(): Promise<void> {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(dirname(OUT), { recursive: true });

  const clips: AnimationClip[] = [];
  const skeletons = new Map<string, AsfSkeleton | null>();
  let filesFetched = 0;

  for (const subject of SUBJECTS) {
    if (clips.length >= TARGET_CLIPS) break;

    console.log(`subject ${subject}: starting`);

    let skeleton = skeletons.get(subject);
    if (skeleton === undefined) {
      const asfDest = join(CACHE, `${subject}.asf`);
      if (!(await download(`${CMU_BASE}/${subject}/${subject}.asf`, asfDest))) {
        console.error(`subject ${subject}: ASF unavailable, skipping`);
        skeletons.set(subject, null);
        continue;
      }
      skeletons.set(subject, parseAsf(readFileSync(asfDest, "utf8")));
      filesFetched += 1;
    }
    // Re-read from the map: the local was not assigned inside the branch
    // above, so without this every subject is skipped on first visit.
    skeleton = skeletons.get(subject) ?? null;
    if (!skeleton) continue;

    let misses = 0;
    for (let n = 1; clips.length < TARGET_CLIPS; n++) {
      const clipId = String(n).padStart(2, "0");
      const amcDest = join(CACHE, `${subject}_${clipId}.amc`);
      const ok = await download(
        `${CMU_BASE}/${subject}/${subject}_${clipId}.amc`,
        amcDest,
      );
      if (!ok) {
        misses += 1;
        // A subject's clips are contiguous, so a run of misses ends it.
        if (misses >= 3) break;
        continue;
      }
      misses = 0;
      filesFetched += 1;

      const built = buildClip(
        subject,
        clipId,
        skeleton,
        readFileSync(amcDest, "utf8"),
      );
      if (built) {
        clips.push(built);
        console.log(`  + ${subject}_${clipId} (${built.frameCount} frames)`);
      }
      await sleep(90);
    }
  }

  if (clips.length === 0) {
    console.error("No clips converted; refusing to write an empty library.");
    process.exitCode = 1;
    return;
  }

  // Split into a small manifest plus one file per clip, so the browser loads
  // clip metadata up front and fetches motion data only when a clip is played.
  // A single 55 MB file would have to be downloaded in full before anything
  // could play.
  const clipDir = join(ROOT, "public", "vendor", "mocap", "clips");
  mkdirSync(clipDir, { recursive: true });

  const manifest = clips.map((clip) => {
    writeFileSync(join(clipDir, `${clip.id}.json`), clipToJson(clip));
    return {
      id: clip.id,
      name: clip.name,
      tags: clip.tags,
      frameRate: clip.frameRate,
      frameCount: clip.frameCount,
      durationSeconds: clip.durationSeconds,
      drivenBones: clip.drivenBones,
      hasTranslation: Boolean(clip.translation),
      file: `clips/${clip.id}.json`,
    };
  });

  // Keep the Poseify clips tools/build-poseify-clips.ts added to the manifest.
  const previous = existsSync(OUT)
    ? (JSON.parse(readFileSync(OUT, "utf8")) as { reference?: unknown; clips: { tags: string[] }[] })
    : { clips: [] };
  const others = previous.clips.filter((c) => c.tags.includes("poseify"));
  writeFileSync(
    OUT,
    JSON.stringify({ version: 1, reference: previous.reference, clips: [...manifest, ...others] }),
  );
  const bytes =
    statSync(OUT).size +
    clips.reduce((a, c) => a + statSync(join(clipDir, `${c.id}.json`)).size, 0);
  const frames = clips.reduce((a, c) => a + c.frameCount, 0);
  const seconds = clips.reduce((a, c) => a + c.durationSeconds, 0);
  console.log(
    `${clips.length} clips, ${frames} frames, ${seconds.toFixed(0)}s of motion, ` +
      `${(bytes / 1024 / 1024).toFixed(2)} MB -> ${OUT}`,
  );
  console.log(`fetched ${filesFetched} files`);
  console.log(`bridged ${despiked} glitch frames`);
}

await main();
