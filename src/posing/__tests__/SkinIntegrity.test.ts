import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { findModel, normaliseToMetres } from "../../models/ModelCatalog";
import { restoreSkinBindPose } from "../../models/ModelLoader";
import { PosableSkeleton } from "../PosableSkeleton";

// Loads a real catalogue FBX the way the app does, then checks that building
// a PosableSkeleton leaves the skin exactly on the mesh at rest. Recomputing
// the authored bind inverses once sent every vertex ~175 m off (cm vs m),
// which shredded every figure in the viewport and scene previews.

function loadReal(id: string): { root: THREE.Object3D; config: NonNullable<ReturnType<typeof findModel>> } {
  const config = findModel(id)!;
  const buf = readFileSync(join(process.cwd(), "public", config.path!));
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

describe("skin integrity on real rigs", () => {
  it.each(["bot_x_fixed", "horse"])("%s stays on its mesh after the skeleton is built", (id) => {
    const { root, config } = loadReal(id);
    new PosableSkeleton(root, config, { requireHands: false, bindHands: true });
    expect(restSkinError(root)).toBeLessThan(1e-3);
  });
});
