import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { flattenLibraryProp } from "../PropSystem";
import { buildProp, findProp } from "../PropCatalog";

/** A prop file as the library ships it: one mesh node with a baked -90 deg X and scale. */
function libraryFile(bakedScale: number): THREE.Group {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.02));
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.setScalar(bakedScale);
  const root = new THREE.Group();
  root.add(mesh);
  return root;
}

describe("flattenLibraryProp", () => {
  it("moves the baked mesh transform onto the root, so a scene transform replaces it", () => {
    const root = flattenLibraryProp(libraryFile(100));
    expect(root.scale.x).toBeCloseTo(100);
    expect(new THREE.Euler().setFromQuaternion(root.quaternion).x).toBeCloseTo(-Math.PI / 2);
    expect(root.children[0].scale.x).toBe(1);

    // A scene saves the mesh node's own transform: rotation -90 deg X, scale 100 (cm scene)
    // -> applied to the root in metres it must give the same world size as the file's default.
    root.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    root.scale.setScalar(100 * 0.01);
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(0.8); // the 0.8-unit blade, lying along Z after the -90 deg turn
  });

  it("does not double the rotation (the bug that tipped props 90 deg off the hand)", () => {
    const root = flattenLibraryProp(libraryFile(1.05));
    root.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    root.updateMatrixWorld(true);
    const mesh = root.children[0];
    const world = new THREE.Euler().setFromQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
    expect(world.x).toBeCloseTo(-Math.PI / 2);
  });
});

describe("scene shapes", () => {
  it.each(["cube", "cone", "cylinder", "dodecahedron", "sphere", "torus"])("%s is a 1 m unit shape", (shape) => {
    const config = findProp(`shape_${shape}`)!;
    const size = new THREE.Box3().setFromObject(buildProp(config.procedural!)).getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.9);
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(1.45);
  });
});
