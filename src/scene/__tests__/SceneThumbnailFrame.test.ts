import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { frame } from "../SceneThumbnail";
import { emptyScene } from "../Scene";

function visible(box: THREE.Box3, cam: THREE.PerspectiveCamera): boolean {
  cam.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
  );
  const { min, max } = box;
  return [0, 1, 2, 3, 4, 5, 6, 7].every((i) =>
    frustum.containsPoint(new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)),
  );
}

describe("scene thumbnail framing", () => {
  const state = emptyScene();
  state.camera = { position: [0, 1, 5], target: [0, 1, 0], fov: 45 };

  it("gives a standing figure a tall frame and keeps it fully in view", () => {
    const box = new THREE.Box3(new THREE.Vector3(-0.25, 0, -0.15), new THREE.Vector3(0.25, 1.8, 0.15));
    const cam = new THREE.PerspectiveCamera();
    expect(frame(state, box, cam)).toBe(480);
    expect(visible(box, cam)).toBe(true);
  });

  it("gives a wide composition a short frame and fits it tightly", () => {
    const box = new THREE.Box3(new THREE.Vector3(-1.5, 0, -0.3), new THREE.Vector3(1.5, 1, 0.3));
    const cam = new THREE.PerspectiveCamera();
    const height = frame(state, box, cam);
    expect(height).toBeLessThan(320);
    expect(visible(box, cam)).toBe(true);
    // Tight: noticeably closer than the 12x-radius starting distance.
    expect(cam.position.distanceTo(box.getCenter(new THREE.Vector3()))).toBeLessThan(6);
  });
});
