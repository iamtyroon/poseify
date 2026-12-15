import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { findModel, normaliseToMetres } from "../../models/ModelCatalog";
import { restoreSkinBindPose } from "../../models/ModelLoader";
import { PosableSkeleton } from "../PosableSkeleton";
import { clonePosable } from "../../scene/SceneThumbnail";

// Loads a real catalogue FBX the way the app does, then checks that building
// a PosableSkeleton leaves the skin exactly on the mesh at rest. Recomputing
// the authored bind inverses once sent every vertex ~175 m off (cm vs m),
// which shredded every figure in the viewport and scene previews.
// The FBX files stream from Hugging Face; these checks run only when a local
// copy is present (npm run assets:pull) and are skipped otherwise.

const LIBRARY = join(process.cwd(), "public", "reference", "library");
const available = existsSync(LIBRARY);

function loadReal(id: string): { root: THREE.Object3D; config: NonNullable<ReturnType<typeof findModel>> } {
  const config = findModel(id)!;
  const buf = readFileSync(join(LIBRARY, (config as { file: string }).file));
  const root = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
  restoreSkinBindPose(root);
  normaliseToMetres(root);
  return { root, config };
}

/** Largest gap between CPU-skinned rest vertices and the unskinned mesh. */
function restSkinError(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  let worst = 0;
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const position = mesh.geometry.getAttribute("position");
    const skinned = new THREE.Vector3();
    const plain = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 97) {
      skinned.fromBufferAttribute(position, i);
      mesh.applyBoneTransform(i, skinned);
      plain.fromBufferAttribute(position, i);
      worst = Math.max(worst, skinned.applyMatrix4(mesh.matrixWorld).distanceTo(plain.applyMatrix4(mesh.matrixWorld)));
    }
  });
  return worst;
}

describe.skipIf(!available)("skin integrity on real rigs", () => {
  it.each(["bot_x_fixed", "horse"])("%s stays on its mesh after the skeleton is built", (id) => {
    const { root, config } = loadReal(id);
    new PosableSkeleton(root, config, { requireHands: false, bindHands: true });
    expect(restSkinError(root)).toBeLessThan(1e-3);
  });

  it("a moved clone (as the scene previews use) also stays on its mesh", () => {
    const { root, config } = loadReal("realistic_woman");
    const clone = clonePosable(root);
    clone.position.set(-2, 0, 2);
    new PosableSkeleton(clone, config, { requireHands: false, bindHands: true });
    expect(restSkinError(clone)).toBeLessThan(1e-3);
  });
});

describe.skipIf(!available)("animal scene poses", () => {
  it("a humanoid-named cat poses its tail without exposing it as a joint handle", () => {
    const { root, config } = loadReal("cat");
    const skeleton = new PosableSkeleton(root, config, { requireHands: false, bindHands: true });
    const handles = skeleton.getBoneNames().length;
    const tail = root.getObjectByName("Tail001")!;
    const before = tail.quaternion.clone();
    skeleton.applyPose({ Tail001: [0.5, 0, 0, Math.sqrt(0.75)] });
    expect(tail.quaternion.angleTo(before)).toBeGreaterThan(0.1);
    expect(skeleton.getBoneNames().length).toBe(handles);
  });
});
