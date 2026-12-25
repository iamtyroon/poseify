import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ObjectController, clearObjectColor, setObjectColor } from "../ObjectState";

const duplicate = ObjectController.prototype.duplicateObject;
const colorOf = (o: THREE.Object3D): string =>
  ((o.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();

function redBox(): THREE.Group {
  return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: "#ff0000" })));
}

describe("duplicateObject", () => {
  it("gives a copy its own colour, and lets it go back to the authored one", () => {
    const source = redBox();
    setObjectColor(source, "#00ff00");
    const copy = duplicate(source, 1);
    expect([colorOf(source), colorOf(copy)]).toEqual(["00ff00", "00ff00"]);

    setObjectColor(copy, "#0000ff");
    expect(colorOf(source)).toBe("00ff00");
    clearObjectColor(copy);
    clearObjectColor(source);
    expect([colorOf(source), colorOf(copy)]).toEqual(["ff0000", "ff0000"]);
  });

  it("gives a skinned copy its own skeleton, so it does not draw over the original", () => {
    const bone = new THREE.Bone();
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    mesh.bind(new THREE.Skeleton([bone]));
    const copy = duplicate(new THREE.Group().add(bone, mesh), 1);
    const copied = copy.children[1] as THREE.SkinnedMesh;
    expect(copied.skeleton.bones[0]).toBe(copy.children[0]);
    expect(copied.skeleton.bones[0]).not.toBe(bone);
  });
});
