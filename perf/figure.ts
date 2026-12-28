// A 60,000-vertex figure with 60 joints, built in code so any checkout can
// measure export without the asset download.
import * as THREE from "three";
import { exportObj } from "../src/export/ObjExport";

const VERTICES = 60_000;
const JOINTS = 60;

function figure(): THREE.SkinnedMesh {
  const bones = Array.from({ length: JOINTS }, () => new THREE.Bone());
  bones.forEach((bone, i) => {
    if (i === 0) return;
    bone.position.y = 1.7 / JOINTS;
    bones[i - 1].add(bone);
  });
  const at = new Float32Array(VERTICES * 3);
  const joint = new Uint16Array(VERTICES * 4);
  const weight = new Float32Array(VERTICES * 4);
  for (let i = 0; i < VERTICES; i += 1) {
    const height = i / VERTICES;
    at.set([Math.cos(i) * 0.2, height * 1.7, Math.sin(i) * 0.2], i * 3);
    const first = Math.min(JOINTS - 4, Math.floor(height * JOINTS));
    joint.set([first, first + 1, first + 2, first + 3], i * 4);
    weight.set([0.4, 0.3, 0.2, 0.1], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(joint, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  bones[30].rotation.z = 0.5;
  return mesh;
}

const posed = figure();

export const exportFigure = (): number => exportObj(posed).length;
