// Wavefront OBJ export of a posed figure.
//
// OBJ is the interchange format artists use to bring a pose into Blender or
// ZBrush for sculpting, so the exported mesh must carry the *posed* vertex
// positions, not the rest pose. MeshKernel does that part.

import * as THREE from "three";
import { loadMeshKernel, type MeshKernel } from "./MeshKernel";

export interface ObjExportOptions {
  name?: string;
}

/** The meshes an export writes. A hidden mesh is not part of what the artist can see. */
function meshesIn(root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.visible && mesh.geometry?.getAttribute("position")) meshes.push(mesh);
  });
  return meshes;
}

/** Each mesh's lines. Vertices are numbered from `first` on, because OBJ counts across the whole file. */
function meshTexts(kernel: MeshKernel, meshes: THREE.Mesh[], first: number): { texts: string[]; next: number } {
  let next = first;
  const texts = meshes.map((mesh) => {
    const text = kernel.objText(mesh, next);
    next += mesh.geometry.getAttribute("position").count;
    return text;
  });
  return { texts, next };
}

/** Serialise an Object3D subtree to OBJ text, posed and placed as it is in the scene. */
export async function exportObj(root: THREE.Object3D, { name = "poseify" }: ObjExportOptions = {}): Promise<string> {
  const kernel = await loadMeshKernel();
  const meshes = meshesIn(root);
  const { texts } = meshTexts(kernel, meshes, 1);
  return `# Poseify export\no ${name}\n${texts.map((text, i) => `o ${meshes[i].name || name}\n${text}`).join("")}`;
}

export interface SceneObjSource {
  name: string;
  root: THREE.Object3D;
}

/** Export every mesh in a scene as one OBJ, models and props together. */
export async function exportSceneObj(
  sources: readonly SceneObjSource[],
  { name = "scene" }: ObjExportOptions = {},
): Promise<string> {
  const kernel = await loadMeshKernel();
  const out = [`# Poseify scene export\no ${name}\n`];
  let first = 1;
  for (const source of sources) {
    const { texts, next } = meshTexts(kernel, meshesIn(source.root), first);
    // An object with no geometry is skipped rather than emitted as an empty
    // group, so a hidden or unloaded prop leaves no stub in the file.
    if (next > first) out.push(`# ${source.name}\n`, ...texts);
    first = next;
  }
  return out.join("");
}
