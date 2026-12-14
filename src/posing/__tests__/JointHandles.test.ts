import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { JointHandles } from "../JointHandles";
import type { PosableSkeleton } from "../PosableSkeleton";
import { gizmoSizeFor, DEFAULT_LOAD_CONFIG } from "../../models/ModelLoadConfig";

const config = { ...DEFAULT_LOAD_CONFIG, id: "t", name: "t" };

/** Minimal rig: a 0.6 torso chain plus one arm bone and one finger. */
function fakeSkeleton(): PosableSkeleton {
  const bones = new Map<string, THREE.Bone>();
  let parent: THREE.Bone | null = null;
  for (const name of ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"]) {
    const bone = new THREE.Bone();
    bone.position.y = parent ? 0.12 : 1;
    parent?.add(bone);
    bones.set(name, bone);
    parent = bone;
  }
  for (const name of ["LeftArm", "LeftHandIndex1"]) {
    const bone = new THREE.Bone();
    bones.get("Spine2")!.add(bone);
    bones.set(name, bone);
  }
  bones.get("Hips")!.updateMatrixWorld(true);
  return {
    getBoneNames: () => [...bones.keys()],
    getBone: (n: string) => bones.get(n),
    gizmoSize: (n: string) => gizmoSizeFor(config, n),
  } as unknown as PosableSkeleton;
}

describe("JointHandles", () => {
  it("sizes handles from torso length and backplates IK joints only", () => {
    const handles = new JointHandles();
    handles.setSkeleton(fakeSkeleton());
    const mesh = (name: string) =>
      handles.object.getObjectByName(`JointHandle:${name}`) as THREE.Mesh;

    expect(handles.count).toBe(8);
    expect(mesh("LeftArm").scale.x).toBeCloseTo(0.6 * 0.011 * 3);
    expect(mesh("Hips").scale.x).toBeCloseTo(mesh("LeftArm").scale.x * 2);
    expect(mesh("LeftHandIndex1").scale.x).toBeCloseTo((mesh("LeftArm").scale.x / 3) * 0.6);

    expect(mesh("LeftArm").children[0]).toBeInstanceOf(THREE.Sprite);
    expect(mesh("Hips").children[0]).toBeInstanceOf(THREE.Sprite);
    expect(mesh("Spine").children).toHaveLength(0);
    expect(mesh("LeftHandIndex1").children).toHaveLength(0);
  });

  it("picks the handle under the pointer, not one nearer the camera", () => {
    const handles = new JointHandles();
    handles.setSkeleton(fakeSkeleton());
    handles.setVisible(true);
    const camera = new THREE.PerspectiveCamera(50, 1.6, 0.01, 100);
    camera.position.set(0, 1.3, 2);
    camera.lookAt(0, 1.3, 0);
    camera.updateMatrixWorld(true);
    const at = (name: string, dx = 0) => {
      const p = handles.object.getObjectByName(`JointHandle:${name}`)!.getWorldPosition(new THREE.Vector3());
      const ndc = p.project(camera);
      const r = new THREE.Raycaster();
      r.setFromCamera(new THREE.Vector2(ndc.x + dx, ndc.y), camera);
      return handles.pickBone(r);
    };
    expect(at("Spine")).toBe("Spine");
    expect(at("Hips")).toBe("Hips");
    expect(at("Hips", 0.5)).toBeNull();
  });
});
