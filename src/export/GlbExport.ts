// GLB export of the posed scene: one file with shape and colour, for Blender,
// Bloodshot and anything else that reads glTF. The pose is baked in, so the
// file needs no skeleton to look right.

import * as THREE from "three";
import type { SceneObjSource } from "./ObjExport";

/** A still copy of a mesh, in world space, exactly as it is posed. */
function bakeMesh(mesh: THREE.Mesh): THREE.Mesh {
  const source = mesh.geometry;
  const { position, normal } = source.attributes;
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(source.index);
  for (const name of ["uv", "color"]) {
    if (source.attributes[name]) geometry.setAttribute(name, source.attributes[name]);
  }

  const skinned = mesh as THREE.SkinnedMesh;
  const toWorld = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const at = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const positions = new Float32Array(position.count * 3);
  const normals = normal && new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    mesh.getVertexPosition(i, at);
    if (normals) {
      tip.fromBufferAttribute(normal, i);
      if (skinned.isSkinnedMesh) {
        // Skinning is affine, so the normal turns the way the step from
        // the vertex to the vertex plus its normal does.
        tip.add(new THREE.Vector3().fromBufferAttribute(position, i));
        skinned.applyBoneTransform(i, tip).sub(at);
      }
      tip.applyMatrix3(toWorld).normalize().toArray(normals, i * 3);
    }
    at.applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  if (normals) geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  const baked = new THREE.Mesh(geometry, mesh.material);
  baked.name = mesh.name;
  return baked;
}

/** Every visible mesh of these figures and props as one GLB, in metres. */
export async function exportSceneGlb(sources: readonly SceneObjSource[]): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const scene = new THREE.Scene();
  for (const { name, root } of sources) {
    // Not updateWorldMatrix(true, true): only this also refreshes skinning.
    root.parent?.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    const group = new THREE.Group();
    group.name = name;
    root.traverseVisible((object) => {
      if (object instanceof THREE.Mesh) group.add(bakeMesh(object));
    });
    if (group.children.length > 0) scene.add(group);
  }
  return (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
}
