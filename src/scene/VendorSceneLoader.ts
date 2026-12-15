// Convert an optional legacy scene format into Poseify's current scene format.\n// This compatibility reader does not fetch a third-party pack or assign\n// provenance to files added separately by a user.\n//\n// The two formats have nothing in common, so this is a real translation rather
// than a field copy:
//
//   vendor .pma                        Poseify SceneState
//   -------------------------------    ------------------------------------
//   units: centimetres                  units: metres            (/ 100)
//   rotations: Euler radians per bone   PoseData: quaternions    (x,y,z,w)
//   bones: "mixamorigHips" etc.        contract names: "Hips"    (retargeter)
//   model id: 60 (numeric)             model id: "bot_x_fixed"   (SCENE_MODEL_MAP)
//   prop id:  162 (numeric)            prop id:  "v162"          (VendorPropCatalog)
//   object rotation: Euler radians     object rotation: quaternion
//   camera: orbitControls + FOV        camera: position + target + fov
//
// The bone rotation is the part that has to be exactly right. A vendor pose is
// an *authored local rotation* in Euler order, which is the same quantity
// PosableSkeleton stores as a quaternion, so the conversion is a straight
// Euler->quaternion with no bind-pose compensation: setBoneRotation already
// composes on top of each bone's bind orientation.

import * as THREE from "three";
import { resolveContractBoneName } from "../rig/Retargeter";
import { HIP_BONE } from "../rig/RigContract";
import { findProp } from "../props/PropCatalog";
import { CUSTOM_PROP_CATALOG } from "../props/CustomPropCatalog";
import { customPropKey } from "../props/customPropKey";
import { sceneModelPoseifyId } from "./SceneModelMap";
import {
  SCENE_FORMAT_VERSION,
  emptyScene,
  type ObjectTransform,
  type SceneModel,
  type SceneProp,
  type SceneState,
} from "./Scene";
import type { PoseData } from "../posing/PosableSkeleton";
import { asset, site } from "../config/assets";

export const VENDOR_SCENE_BASE = asset("reference/library/scenes");

/** Vendor world units are centimetres; Poseify works in metres. */
const CM_TO_M = 0.01;


// --- the vendor payload, as far as we care about it -----------------------

interface VendorBone {
  rotation?: { x?: number; y?: number; z?: number };
  position?: { x?: number; y?: number; z?: number };
  scale?: { x?: number; y?: number; z?: number };
}

interface VendorObject {
  name?: string;
  isModel?: boolean;
  isProp?: boolean;
  isCustomProp?: boolean;
  /** OBJ text of a prop the scene's author uploaded. */
  customPropData?: string;
  isLight?: boolean;
  isImage?: boolean;
  isDeleted?: boolean;
  isHidden?: boolean;
  /** A group object: its transform is the parent of every member's. */
  isGroup?: boolean;
  sceneID?: number;
  /** The group this object belongs to, or 0 for none. */
  groupSceneID?: number;
  modelOrPropID?: number | null;
  bones?: VendorBone[] | null;
  position?: { x?: number; y?: number; z?: number };
  rotation?: { x?: number; y?: number; z?: number };
  scale?: { x?: number; y?: number; z?: number };
}

interface VendorScene {
  sceneObjects?: Record<string, VendorObject>;
  orbitControls?: {
    position?: { x?: number; y?: number; z?: number };
    target?: { x?: number; y?: number; z?: number };
  };
  FOV?: number;
}

export interface VendorSceneSummary {
  id: string;
  name: string;
  category: string;
  description: string;
  /** CDN filename, e.g. `sword_fight_jump_attack_fixed.pma` */
  file: string;
}

// --- the search index ------------------------------------------------------

export const VENDOR_SCENE_INDEX_URL = site("catalog/scenes.json");

let indexPromise: Promise<VendorSceneSummary[]> | null = null;

/**
 * Load the premade-scene index once and cache it.
 *
 * The index is ~1 MB, so it is fetched on first use rather than bundled. A
 * failure is cached as a rejection too, so a missing vendor directory does not
 * re-request on every keystroke in the picker.
 */
export function loadVendorSceneIndex(): Promise<VendorSceneSummary[]> {
  if (indexPromise) return indexPromise;
  indexPromise = (async () => {
    const res = await fetch(VENDOR_SCENE_INDEX_URL);
    if (!res.ok) {
      throw new Error(`Scene index unavailable: HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      scenes?: VendorSceneSummary[];
    };
    return data.scenes ?? [];
  })().catch((err) => {
    indexPromise = null;
    throw err;
  });
  return indexPromise;
}

/**
 * Filter the scene index by a free-text query and an optional category.
 *
 * Matches name, category and description, because the vendor names are terse
 * ("anime_kissing_poses7") while the description is the only place the actual
 * subject is written out.
 */
export function searchVendorScenes(
  scenes: readonly VendorSceneSummary[],
  query: string,
  category?: string,
): VendorSceneSummary[] {
  const q = query.trim().toLowerCase();
  let out = scenes;
  if (category) {
    out = out.filter((s) => s.category.split(",").includes(category));
  }
  if (!q) return [...out];
  const terms = q.split(/\s+/);
  return out.filter((s) => {
    const hay =
      `${s.name} ${s.category} ${s.description} ${s.file}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Every distinct tag in the index, with counts, for the category filter. */
export function vendorSceneCategories(
  scenes: readonly VendorSceneSummary[],
): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of scenes) {
    for (const tag of s.category.split(",")) {
      const t = tag.trim();
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// --- helpers ---------------------------------------------------------------

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function vec3(
  v: { x?: number; y?: number; z?: number } | undefined,
  fallback: [number, number, number],
): [number, number, number] {
  if (!v) return fallback;
  return [num(v.x, fallback[0]), num(v.y, fallback[1]), num(v.z, fallback[2])];
}

/**
 * The six "Basic Shapes" props (ids 1-6) are the only vendor prop FBX that are
 * not public -- they return HTTP 403. Poseify already ships each of them as a
 * built-in primitive, so a scene that drops a Cube should still get a cube.
 * Mapping them here turns ~850 otherwise-skipped prop instances back into
 * visible geometry.
 */
const BASIC_SHAPE_ALIAS: Record<number, string> = {
  1: "shape_cube",
  2: "shape_cone",
  3: "shape_cylinder",
  4: "shape_dodecahedron",
  5: "shape_sphere",
  6: "shape_torus",
};

const CUSTOM_PROP_BY_KEY = new Map(CUSTOM_PROP_CATALOG.map((entry) => [entry.key, entry.id]));

/** Scene prop ids whose file the library already holds under another id. */
const PROP_ID_ALIAS: Record<number, string> = {
  191: "v60", // Mustang GT - Low Poly
  559: "v558", // Shelter1 Closed
  486: "v485", // Japanese Big Arch8: the plain torii is big_arch7_japanese's mesh
};

/** Euler radians (vendor XYZ order) -> quaternion tuple. */
function eulerToQuat(
  e: { x?: number; y?: number; z?: number } | undefined,
): [number, number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(num(e?.x), num(e?.y), num(e?.z), "XYZ"),
  );
  return [q.x, q.y, q.z, q.w];
}

/**
 * Convert a vendor bone map into Poseify's PoseData.
 *
 * The vendor payload wraps the map in a single-element array
 * (`bones: [{...}]`) and keys bones with their namespaced source names. Bone
 * names go through the retargeter's own resolver, so a scene's pose lands on
 * exactly the joints the skeleton retargeter bound -- face and finger bones
 * that have no contract equivalent are dropped rather than guessed at.
 */
function vendorBonesToPose(bones: VendorBone[] | null | undefined): PoseData {
  const pose: PoseData = {};
  if (!Array.isArray(bones) || bones.length === 0) return pose;
  for (const entry of bones) {
    if (!entry || typeof entry !== "object") continue;
    for (const [sourceName, data] of Object.entries(
      entry as Record<string, VendorBone>,
    )) {
      if (!data || typeof data !== "object") continue;
      // Bones with no humanoid name (a tail, extra toes, a horse's cannon
      // bones) keep the rig's own name: dropping them left those limbs at bind
      // and swung tails and hooves through the floor.
      const name = resolveContractBoneName(sourceName) ?? sourceName;
      // Absolute local rotation: identity is a real value here (it differs
      // from the bind on most bones), so every bone is kept.
      pose[name] = eulerToQuat(data.rotation);
    }
  }
  return pose;
}

/**
 * A saved field of the hip bone, in the rig's own bone space.
 *
 * position: where the scene actually places a figure (and how low it
 * crouches); the model object itself usually sits at the origin.
 * scale: how the scene resizes or reproportions the whole figure (~500
 * scenes); scale on the root bone carries down to every descendant.
 * Same rig family as ours, so both apply as-is.
 */
function vendorHips(
  bones: VendorBone[] | null | undefined,
  field: "position" | "scale",
): [number, number, number] | undefined {
  if (!Array.isArray(bones)) return undefined;
  const fallback: [number, number, number] = field === "scale" ? [1, 1, 1] : [0, 0, 0];
  let rootValue: VendorBone["position"];
  for (const entry of bones) {
    if (!entry || typeof entry !== "object") continue;
    for (const [sourceName, data] of Object.entries(entry as Record<string, VendorBone>)) {
      const value = data?.[field];
      if (!value) continue;
      if (resolveContractBoneName(sourceName) === HIP_BONE) return vec3(value, fallback);
      // Bones are saved root-first: on a rig with no hips (the horse's
      // Pelvis) the first one is the root that places the figure.
      rootValue ??= value;
    }
  }
  if (rootValue) return vec3(rootValue, fallback);
  return undefined;
}

// --- conversion ------------------------------------------------------------

export interface VendorSceneConversion {
  scene: SceneState;
  /** Objects that could not be represented, with the reason. */
  skipped: string[];
}

/**
 * Objects can sit in a group whose own transform is their parent's (243
 * library groups carry one; groups can nest). Compose a member's transform
 * with its group chain into the scene space Poseify places objects in.
 */
function groupedTransforms(objects: VendorObject[]): (obj: VendorObject, local: ObjectTransform) => { transform: ObjectTransform; hidden: boolean } {
  const groups = new Map(objects.filter((o) => o?.isGroup && o.sceneID !== undefined).map((o) => [o.sceneID!, o]));
  const world = new Map<number, { matrix: THREE.Matrix4; hidden: boolean }>();
  const groupWorld = (id: number, seen = new Set<number>()): { matrix: THREE.Matrix4; hidden: boolean } => {
    const cached = world.get(id);
    if (cached) return cached;
    const group = groups.get(id);
    if (!group || seen.has(id)) return { matrix: new THREE.Matrix4(), hidden: false };
    seen.add(id);
    const parent = group.groupSceneID ? groupWorld(group.groupSceneID, seen) : { matrix: new THREE.Matrix4(), hidden: false };
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...vec3(group.position, [0, 0, 0]).map((n) => n * CM_TO_M)),
      new THREE.Quaternion(...eulerToQuat(group.rotation)),
      new THREE.Vector3(...vec3(group.scale, [1, 1, 1])),
    );
    const result = { matrix: parent.matrix.clone().multiply(local), hidden: parent.hidden || !!group.isHidden || !!group.isDeleted };
    world.set(id, result);
    return result;
  };
  return (obj, local) => {
    if (!obj.groupSceneID || !groups.has(obj.groupSceneID)) return { transform: local, hidden: false };
    const group = groupWorld(obj.groupSceneID);
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    group.matrix
      .clone()
      .multiply(new THREE.Matrix4().compose(new THREE.Vector3(...local.position), new THREE.Quaternion(...local.rotation), new THREE.Vector3(...local.scale)))
      .decompose(position, rotation, scale);
    return {
      transform: { position: position.toArray(), rotation: rotation.toArray() as [number, number, number, number], scale: scale.toArray() },
      hidden: group.hidden,
    };
  };
}

/**
 * Convert a decoded vendor scene into Poseify's format.
 *
 * `name` is used for the scene title because the vendor file itself carries no
 * name -- that lives in the catalogue row.
 */
export function convertVendorScene(
  raw: unknown,
  name: string,
): VendorSceneConversion {
  const skipped: string[] = [];
  const scene = emptyScene(name);
  scene.version = SCENE_FORMAT_VERSION;

  const src = raw as VendorScene | null;
  const objects = Object.values(src?.sceneObjects ?? {});
  // Deleted objects are how the vendor app models "removed but remembered";
  // a restored scene must not resurrect them.
  const live = objects.filter((o) => o && !o.isDeleted);
  const inGroup = groupedTransforms(objects);

  for (const obj of live) {
    if (obj.isLight || obj.isImage) continue;

    const id = obj.modelOrPropID;

    if (obj.isModel) {
      if (id === null || id === undefined) {
        skipped.push(`model "${obj.name ?? "?"}" has no id`);
        continue;
      }
      const poseifyId = sceneModelPoseifyId(id);
      if (!poseifyId) {
        skipped.push(`model id ${id} (${obj.name ?? "?"}) has no Poseify model`);
        continue;
      }
      const model: SceneModel = {
        id: poseifyId,
        pose: vendorBonesToPose(obj.bones),
        poseSpace: "absolute",
        rootPosition: vendorHips(obj.bones, "position"),
        rootScale: vendorHips(obj.bones, "scale"),
        transform: {
          position: vec3(obj.position, [0, 0, 0]).map((n) => n * CM_TO_M) as [number, number, number],
          rotation: eulerToQuat(obj.rotation),
          scale: vec3(obj.scale, [1, 1, 1]),
        },
      };
      const placed = inGroup(obj, model.transform);
      model.transform = placed.transform;
      model.state = obj.isHidden || placed.hidden ? { hidden: true } : undefined;
      scene.models.push(model);
      continue;
    }

    if (obj.isProp || obj.isCustomProp) {
      // A prop the scene's author uploaded: its mesh was embedded in the scene
      // and extracted to props/custom/ (tools/extract-custom-props.ts).
      const custom = obj.customPropData && obj.name
        ? CUSTOM_PROP_BY_KEY.get(customPropKey(obj.name, obj.customPropData))
        : undefined;
      if (custom === undefined && (id === null || id === undefined)) {
        skipped.push(`prop "${obj.name ?? "?"}" has no id`);
        continue;
      }
      // Vendor prop ids are numeric; the generated prop catalogue namespaces
      // them as `v<id>` so they cannot collide with the built-in props. The six
      // basic shapes are 403 on the CDN and fall back to a built-in primitive.
      const propId = custom ?? BASIC_SHAPE_ALIAS[id!] ?? PROP_ID_ALIAS[id!] ?? `v${id}`;
      if (!findProp(propId)) {
        // A prop whose FBX 403'd, or one the app no longer lists. The scene
        // still loads without it rather than failing whole.
        skipped.push(`prop id ${id} (${obj.name ?? "?"}) is not in the catalogue`);
        continue;
      }
      const prop: SceneProp = {
        id: propId,
        name: obj.name,
        transform: {
          position: vec3(obj.position, [0, 0, 0]).map((n) => n * CM_TO_M) as [number, number, number],
          rotation: eulerToQuat(obj.rotation),
          // The saved transform is the prop file's mesh node, so it replaces
          // that node's baked transform (see flattenLibraryProp). The scene is
          // in centimetres, so a library prop's scale converts like a position.
          // Basic shapes are 1 m unit primitives and take the scale as-is.
          scale: vec3(obj.scale, [1, 1, 1]).map((n) => (propId.startsWith("shape_") ? n : n * CM_TO_M)) as [
            number,
            number,
            number,
          ],
        },
      };
      const placed = inGroup(obj, prop.transform);
      prop.transform = placed.transform;
      prop.state = obj.isHidden || placed.hidden ? { hidden: true } : undefined;
      scene.props.push(prop);
      continue;
    }
  }

  // Camera. The vendor stores the orbit camera rather than a free camera, so
  // the position/target pair maps straight onto Poseify's orbit camera.
  const orbit = src?.orbitControls;
  if (orbit) {
    scene.camera.position = vec3(
      orbit.position,
      scene.camera.position,
    ).map((n) => n * CM_TO_M) as [number, number, number];
    scene.camera.target = vec3(orbit.target, scene.camera.target).map(
      (n) => n * CM_TO_M,
    ) as [number, number, number];
  }
  if (typeof src?.FOV === "number" && Number.isFinite(src.FOV)) {
    scene.camera.fov = src.FOV;
  }

  return { scene, skipped };
}

/**
 * Fetch and convert one vendor scene by its catalogue filename.
 */
export async function loadVendorScene(
  file: string,
  name: string,
): Promise<VendorSceneConversion> {
  const url =
    VENDOR_SCENE_BASE + "/" + file.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Scene "${name}" failed to load: HTTP ${res.status}`);
  }
  return convertVendorScene(await res.json(), name);
}
