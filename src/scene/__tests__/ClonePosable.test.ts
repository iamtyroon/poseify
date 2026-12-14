import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { clonePosable } from "../SceneThumbnail";

function skinnedTemplate(): { root: THREE.Group; mesh: THREE.SkinnedMesh } {
  const bone = new THREE.Bone();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh };
}

describe("clonePosable", () => {
  it("gives each clone its own bind inverses, so posing a clone never corrupts the template", () => {
    const { root, mesh } = skinnedTemplate();
    const before = mesh.skeleton.boneInverses[0].clone();
    const clone = clonePosable(root);
    let cloned: THREE.SkinnedMesh | undefined;
    clone.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) cloned = o as THREE.SkinnedMesh; });

    // What PosableSkeleton's IK setup does to the clone's skeleton.
    cloned!.skeleton.boneInverses.push(new THREE.Matrix4());
    cloned!.skeleton.boneInverses[0].makeTranslation(5, 5, 5);

    expect(mesh.skeleton.boneInverses).toHaveLength(1);
    expect(mesh.skeleton.boneInverses[0].equals(before)).toBe(true);
  });
});
