// Original sourced figures, plus optional local files.
import { SCENE_MODEL_VARIANTS, VENDOR_CATALOG } from "./VendorCatalog";

import { DEFAULT_LOAD_CONFIG, type ModelLoadConfig } from "./ModelLoadConfig";
import { loadModelFromURL } from "./ModelLoader";
import * as THREE from "three";

export type CatalogEntry = ModelLoadConfig;
const localAssets = import.meta.glob<string>(
  "../local-models/*.{fbx,FBX,glb,GLB}",
  { eager: true, query: "?url&no-inline", import: "default" },
);

export function catalogueFromLocalFiles(files: Record<string, string>): CatalogEntry[] {
  return Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([source, path]) => {
    const file = source.split("/").at(-1)!;
    return {
      ...DEFAULT_LOAD_CONFIG,
      id: file,
      name: file.replace(/\.(fbx|glb)$/i, "").replace(/[_-]+/g, " "),
      family: "Local models",
      path,
    };
  });
}

export const MODEL_CATALOG: readonly CatalogEntry[] = [
  ...VENDOR_CATALOG,
  ...catalogueFromLocalFiles(localAssets),
];

export function findModel(id: string): CatalogEntry | undefined {
  return MODEL_CATALOG.find((model) => model.id === id) ?? SCENE_MODEL_VARIANTS.find((model) => model.id === id);
}

export interface InstantiatedModel {
  root: THREE.Object3D;
  bones: Map<string, THREE.Bone>;
}

/**
 * Load a model from the catalogue.
 *
 * FBX files come in at roughly human height in centimetres (these measure
 * ~1.7-1.8 in scene units but are authored at 100x scale), so anything loaded
 * from disk is normalised to metres here. That keeps posing, IK and export
 * working in consistent units regardless of how the mesh was authored.
 */
export async function loadModel(
  config: CatalogEntry,
  options: { renderer?: THREE.WebGLRenderer } = {},
): Promise<InstantiatedModel> {
  if (!config.path) {
    throw new Error(`Model "${config.id}" has no local file to load.`);
  }

  const { root } = await loadModelFromURL(config.path, options);
  normaliseToMetres(root);

  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if (o instanceof THREE.Bone) bones.set(o.name, o);
    // Loaded assets do not carry shadow flags, and without them the figure
    // casts nothing onto the ground plane.
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { root, bones };
}

/**
 * Rescale a loaded model from centimetres to metres (or, for unknown units,
 * so it stands roughly 1.75 m tall).
 *
 * DCC exports routinely bake in a scale factor; these FBX files measure about
 * 176 units for a 1.76 m figure. Posing, IK and export all assume metres, so
 * the hierarchy is scaled once here instead of compensating downstream.
 *
 * Animals and other non-humanoids are the awkward case: a horse or a werewolf
 * is genuinely not ~1.75 m, so forcing that target would visibly distort them
 * relative to a human standing next to them. The guard below only rescales
 * when the model is clearly authored in the wrong unit (out of the sane metre
 * range), so a correctly-scaled horse keeps its real size.
 *
 * Skinning note: a SkinnedMesh in the default "attached" bind mode recomputes
 * its bind matrix from the mesh's world matrix every frame, so scaling the
 * root after FBXLoader has bound the skeleton makes the deformation collapse.
 * Switching to "detached" with an explicit bind matrix keeps the bind pose
 * fixed while the root carries the scale.
 */
const CM_TO_M = 0.01;

export function normaliseToMetres(
  root: THREE.Object3D,
  targetHeight = 1.75,
): number {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return 1;

  const height = box.max.y - box.min.y;
  if (height < 1e-6) return 1;
  // Already in a plausible metre range for *something* on this planet: leave
  // an artist's own scale choice alone rather than flattening a tall horse to
  // human height or inflating a mouse.
  if (height >= 0.2 && height <= 20) return 1;

  // Library FBX files are authored in centimetres, so convert units rather
  // than forcing a height: a 42 cm cat stays 0.42 m and a child stays a child.
  // Only a size that makes no sense as centimetres (e.g. millimetres) falls
  // back to the target height.
  const asCm = height * CM_TO_M;
  const scale = asCm >= 0.2 && asCm <= 5 ? CM_TO_M : targetHeight / height;

  // Scale the whole hierarchy in place rather than setting root.scale.
  //
  // An FBX armature keeps its bones in a separate subtree from the mesh, and
  // the skin matrices are built from the bones. Setting scale on the wrapper
  // root moves the mesh but leaves the bone matrices unscaled, so skinning
  // collapses to a point. Scaling every top-level node by the same factor
  // keeps mesh and skeleton consistent.
  root.updateMatrixWorld(true);
  for (const child of [...root.children]) {
    child.scale.multiplyScalar(scale);
  }

  root.updateMatrixWorld(true);

  // Attached mode skins straight into world space from the bone matrices, so
  // scaling mesh and armature together already scales the deformation. Do not
  // re-bind: that recomputes the bind from the *mesh* transform and drops any
  // unit conversion the rig carries between geometry and armature (the horse
  // FBX's armature is x100 its mesh), collapsing the skin to a point.
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh && o.skeleton) o.bindMode = THREE.AttachedBindMode;
  });

  return scale;
}

