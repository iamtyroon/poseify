import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import type { ClipLibrary } from "../../anim/ClipPlayer";
import type { AnimationClip } from "../../anim/Clip";
import { findModel, normaliseToMetres } from "../../models/ModelCatalog";
import { restoreSkinBindPose } from "../../models/ModelLoader";
import { PosableSkeleton } from "../PosableSkeleton";

// The shared clip library is converted from one rig (folder 10). The source
// download also holds every clip as authored for each other rig; those are
// the ground truth for how a clip should look on that model. Only runs where
// the (gitignored) source download and converted clips are present.
const ROOT = process.cwd();
const SOURCE = join(ROOT, "missing stuff", "animations");
const MANIFEST = join(ROOT, "public", "catalog", "clips.json");
const CLIPS = ["c9c6a2cf-b96c-11e4-a802-0aaa78deedf9", "009b2b9b-2974-40f2-8825-feb4db36a6b2"];
const available = existsSync(MANIFEST) && existsSync(join(ROOT, "public", "reference", "library")) && CLIPS.every((id) => existsSync(join(SOURCE, "4", `${id}.fbx`)));

const parse = (file: string): THREE.Group => {
  const buf = readFileSync(file);
  return new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
};
const pos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
const ENDS = ["LeftHand", "RightHand", "LeftFoot", "RightFoot"];

/** Hand and foot positions relative to the hips, in standing-hip-heights. */
function ends(get: (n: string) => THREE.Object3D, hipHeight: number): THREE.Vector3[] {
  const hips = pos(get("Hips"));
  return ENDS.map((n) => pos(get(n)).sub(hips).divideScalar(hipHeight));
}

function hipHeight(get: (n: string) => THREE.Object3D): number {
  return pos(get("Hips")).y - Math.min(pos(get("LeftFoot")).y, pos(get("RightFoot")).y);
}

/** Median hand/foot error of the shared clips on `model` against its own rig's take. */
function medianError(folder: number, model: string, retarget: boolean): number {
  const library = JSON.parse(readFileSync(MANIFEST, "utf8")) as ClipLibrary;
  const config = findModel(model)!;
  const root = parse(join(ROOT, "public", "reference", "library", (config as { file: string }).file));
  restoreSkinBindPose(root);
  normaliseToMetres(root);
  const skeleton = new PosableSkeleton(root, config, { bindHands: true });
  root.updateMatrixWorld(true);
  const ours = (n: string) => skeleton.getBone(n)!;
  const oursHip = hipHeight(ours);

  const errors: number[] = [];
  for (const id of CLIPS) {
    const clip = JSON.parse(readFileSync(join(ROOT, "public", "vendor", "mocap", "clips", `${id}.json`), "utf8")) as AnimationClip;
    const truth = parse(join(SOURCE, String(folder), `${id}.fbx`));
    const bones = new Map<string, THREE.Object3D>();
    truth.traverse((o) => {
      const n = o.name.replace(/^.*:/, "").replace(/^mixamorig\d*/, "");
      if ((o as THREE.Bone).isBone && !bones.has(n)) bones.set(n, o);
    });
    truth.updateMatrixWorld(true);
    const theirs = (n: string) => bones.get(n)!;
    const theirHip = hipHeight(theirs);
    const mixer = new THREE.AnimationMixer(truth);
    mixer.clipAction(truth.animations[0]).play();

    for (const t of [0.2, 0.5, 0.8]) {
      const i = Math.round(t * (clip.frameCount - 1));
      mixer.setTime(i / clip.frameRate);
      truth.updateMatrixWorld(true);
      const pose = clip.frames[i].rotations;
      skeleton.applyPose(retarget ? skeleton.fromReference(pose, library.reference!) : pose);
      root.updateMatrixWorld(true);
      const a = ends(theirs, theirHip);
      const b = ends(ours, oursHip);
      a.forEach((v, k) => errors.push(v.distanceTo(b[k])));
    }
  }
  errors.sort((x, y) => x - y);
  return errors[Math.floor(errors.length / 2)];
}

describe.runIf(available)("shared clips on other rigs", () => {
  it("fix the Mixamo Y Bot, whose bone axes differ from the reference rig", () => {
    const before = medianError(4, "mixamo_ybot", false);
    const after = medianError(4, "mixamo_ybot", true);
    expect(before).toBeGreaterThan(0.2);
    expect(after).toBeLessThan(0.07);
  });

  for (const [folder, model] of [[10, "teen_male"], [5, "mixamo_xbot"], [7, "anime_female"], [28, "skeleton"], [36, "werewolf"]] as const) {
    it(`keeps hands and feet close to ${model}'s own take`, () => {
      expect(medianError(folder, model, true)).toBeLessThan(0.07);
    });
  }
});
