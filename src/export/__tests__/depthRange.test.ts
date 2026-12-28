import * as THREE from "three";
import { beforeAll, expect, it } from "vitest";
import { loadMeshKernel } from "../MeshKernel";
import { depthRange } from "../RenderPasses";

beforeAll(loadMeshKernel);

/** A camera at z = 10 looking at the origin. */
function camera(): THREE.Camera {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.position.z = 10;
  return cam;
}

it("spans every visible mesh in front of the camera", () => {
  const scene = new THREE.Scene();
  const box = (z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    mesh.position.z = z;
    scene.add(mesh);
    return mesh;
  };
  box(0);
  box(-5);
  box(30); // behind the camera
  box(-50).visible = false;
  expect(depthRange(scene, camera())).toEqual([9, 16]);
});

it("follows the posed skin, not the rest pose", () => {
  const bone = new THREE.Bone();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 0, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry);
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  bone.rotation.x = Math.PI / 2; // swings the vertex at y = 1 a metre nearer
  const [near, far] = depthRange(new THREE.Scene().add(mesh), camera());
  expect(near).toBeCloseTo(9, 12);
  expect(far).toBeCloseTo(10, 12);
});

it("falls back to 0..1 when there is nothing to measure", () => {
  expect(depthRange(new THREE.Scene(), camera())).toEqual([0, 1]);
});
