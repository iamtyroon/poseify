import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { restoreSkinBindPose } from "../ModelLoader";

describe("restoreSkinBindPose", () => {
  it("restores the bind pose under a rotated, scaled armature node (Blender export)", () => {
    // The horse: armature node carries the -90 deg X axis fix and x100 scale.
    const root = new THREE.Group();
    const armature = new THREE.Group();
    armature.rotation.x = -Math.PI / 2;
    armature.scale.setScalar(100);
    const hip = new THREE.Bone();
    const leg = new THREE.Bone();
    leg.position.set(0, 0, -0.01);
    hip.add(leg);
    armature.add(hip);
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    root.add(mesh, armature);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([hip, leg]));
    const bindLeg = leg.getWorldPosition(new THREE.Vector3());

    // The file loads posed differently from its bind pose.
    hip.rotation.y = 1.2;
    leg.position.set(0.3, 0.2, 0);
    root.updateMatrixWorld(true);

    restoreSkinBindPose(root);
    expect(leg.getWorldPosition(new THREE.Vector3()).distanceTo(bindLeg)).toBeLessThan(1e-6);
    // three's Skeleton.pose() lands this leg ~100x away; ours keeps the parent transform.
    expect(armature.scale.x).toBe(100);
  });
});
