// Scene preview thumbnails for the scenes picker.
//
// A scene is rendered for real: every visible model is loaded, cloned, posed
// with the same PosableSkeleton the viewport uses, and placed with its props,
// then framed from the scene's own camera direction. Loaded assets are kept as
// templates, so a page of scenes that share the same bot loads that FBX once.
//
// Failure is never fatal: no WebGL, a missing asset or an unreadable file
// resolves to null (or skips that one object) and the tile keeps a placeholder.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { findModel, loadModel } from "../models/ModelCatalog";
import { loadModelFromURL } from "../models/ModelLoader";
import { buildProp, findProp } from "../props/PropCatalog";
import { flattenLibraryProp } from "../props/PropSystem";
import { PosableSkeleton } from "../posing/PosableSkeleton";
import type { SceneState } from "./Scene";

// Fixed width, height from the scene's own proportions (as the reference
// library's thumbnails do), clamped so one odd scene cannot dominate the grid.
const THUMB_WIDTH = 320;
const MIN_HEIGHT_RATIO = 0.68;
const MAX_HEIGHT_RATIO = 1.5;
const FRAME_PADDING = 1.1;
const BACKGROUND = 0x0d0d0d;

// One neutral clay for everything, so figures and props read as a matched
// set regardless of the source assets' own materials.
const CLAY = new THREE.MeshStandardMaterial({ color: 0xd6d6d6, roughness: 0.85, metalness: 0 });

const cache = new Map<string, string | null>();
const templates = new Map<string, Promise<THREE.Object3D | null>>();

let renderer: THREE.WebGLRenderer | null = null;
let stage: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let unavailable = false;

function ensureRenderer(): THREE.WebGLRenderer | null {
  if (unavailable) return null;
  if (renderer) return renderer;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  } catch {
    unavailable = true;
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.setClearColor(BACKGROUND, 1);

  // Lights ride with the camera so every scene is lit from the viewer's side:
  // bright tops and fronts, shaded undersides, a faint rim for separation.
  stage = new THREE.Scene();
  stage.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 1.0));
  camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(1.5, 3, 4);
  const fill = new THREE.DirectionalLight(0xffffff, 0.4);
  fill.position.set(-4, 1, 2);
  const rim = new THREE.DirectionalLight(0xffffff, 0.3);
  rim.position.set(0, 2, -4);
  camera.add(key, fill, rim);
  stage.add(camera);
  return renderer;
}

/**
 * Clone a cached model for posing without touching the template.
 *
 * SkeletonUtils.clone shares the skeleton's boneInverses array with the
 * source, and PosableSkeleton's IK setup appends target bones and recomputes
 * every inverse in place. On a shared array that corrupts the template, and
 * every later clone skins against garbage (meshes tear into sheets). Each
 * clone gets its own copies.
 */
export function clonePosable(base: THREE.Object3D): THREE.Object3D {
  const root = cloneSkinned(base);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.boneInverses = mesh.skeleton.boneInverses.map((m) => m.clone());
  });
  return root;
}

/** Load an asset once; later scenes clone the template instead of re-fetching. */
function template(key: string, load: () => Promise<THREE.Object3D>): Promise<THREE.Object3D | null> {
  let pending = templates.get(key);
  if (!pending) {
    pending = load().catch(() => null);
    templates.set(key, pending);
  }
  return pending;
}

async function buildModels(state: SceneState, gl: THREE.WebGLRenderer, group: THREE.Group): Promise<void> {
  for (const spec of state.models) {
    if (spec.state?.hidden) continue;
    const config = findModel(spec.id);
    if (!config) continue;
    const base = await template(`model:${config.id}`, async () => (await loadModel(config, { renderer: gl })).root);
    if (!base) continue;
    const root = clonePosable(base);
    root.position.fromArray(spec.transform.position);
    root.quaternion.fromArray(spec.transform.rotation);
    root.scale.fromArray(spec.transform.scale);
    try {
      const skeleton = new PosableSkeleton(root, config, { requireHands: false, bindHands: true });
      const pose = spec.poseSpace === "absolute" ? skeleton.fromAbsolute(spec.pose) : spec.pose;
      skeleton.applyPose(pose, spec.rootOffset, spec.rootPosition, spec.rootScale);
    } catch {
      continue;
    }
    group.add(root);
  }
}

async function buildProps(
  state: SceneState,
  gl: THREE.WebGLRenderer,
  group: THREE.Group,
  owned: THREE.Object3D[],
): Promise<void> {
  for (const spec of state.props) {
    if (spec.state?.hidden) continue;
    const config = spec.id ? findProp(spec.id) : undefined;
    if (!config) continue;
    let root: THREE.Object3D | null = null;
    if (config.procedural) {
      root = buildProp(config.procedural);
      owned.push(root);
    } else if (config.path) {
      const path = config.path;
      const base = await template(`prop:${path}`, async () => (await loadModelFromURL(path, { renderer: gl })).root);
      root = base ? flattenLibraryProp(cloneSkinned(base)) : null;
    }
    if (!root) continue;
    root.position.fromArray(spec.transform.position);
    root.quaternion.fromArray(spec.transform.rotation);
    root.scale.fromArray(spec.transform.scale);
    group.add(root);
  }
}

/** Bounds of the posed group: skinned meshes measure their deformed shape. */
function posedBounds(group: THREE.Group): THREE.Box3 {
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) o.computeBoundingBox();
  });
  return new THREE.Box3().setFromObject(group);
}

/** Corners of a box, for projecting into camera space. */
function corners(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  return [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z),
  );
}

/** Extent of the points in the camera's tangent plane: x/-z and y/-z. */
function projectedExtent(points: THREE.Vector3[], cam: THREE.PerspectiveCamera): THREE.Box2 | null {
  cam.updateMatrixWorld(true);
  const view = cam.matrixWorldInverse;
  const out = new THREE.Box2();
  for (const p of points) {
    const v = p.clone().applyMatrix4(view);
    if (v.z >= -cam.near) return null;
    out.expandByPoint(new THREE.Vector2(v.x / -v.z, v.y / -v.z));
  }
  return out;
}

/**
 * Frame along the scene's saved camera direction with its saved FOV, then
 * fit the posed bounds tightly: the output aspect follows the composition and
 * the distance is the closest one that keeps everything inside the padding.
 * Returns the output height for THUMB_WIDTH.
 */
export function frame(state: SceneState, box: THREE.Box3, cam: THREE.PerspectiveCamera): number {
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() * 0.5, 0.05);
  const direction = new THREE.Vector3()
    .fromArray(state.camera.position)
    .sub(new THREE.Vector3().fromArray(state.camera.target));
  if (direction.lengthSq() < 1e-6) direction.set(0.45, 0.15, 1);
  direction.normalize();
  cam.fov = state.camera.fov > 5 && state.camera.fov < 120 ? state.camera.fov : 45;
  const points = corners(box);
  const place = (distance: number): THREE.Box2 | null => {
    cam.position.copy(center).addScaledVector(direction, distance);
    cam.near = 0.01;
    cam.far = distance + radius * 4;
    cam.lookAt(center);
    return projectedExtent(points, cam);
  };

  // Aspect from a far, nearly orthographic view of the composition.
  const far = place(radius * 12);
  const size = far ? far.getSize(new THREE.Vector2()) : new THREE.Vector2(1, 1);
  const heightRatio = THREE.MathUtils.clamp(size.y / Math.max(size.x, 1e-6), MIN_HEIGHT_RATIO, MAX_HEIGHT_RATIO);
  cam.aspect = 1 / heightRatio;

  const halfY = Math.tan((cam.fov * Math.PI) / 360) / FRAME_PADDING;
  const halfX = halfY * cam.aspect;
  const fits = (distance: number): boolean => {
    const ext = place(distance);
    return !!ext && ext.min.x >= -halfX && ext.max.x <= halfX && ext.min.y >= -halfY && ext.max.y <= halfY;
  };
  // Closest distance that fits: binary search between "inside it" and "far away".
  let lo = radius * 0.2;
  let hi = radius * 12;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  place(hi);
  cam.updateProjectionMatrix();
  return Math.round(THUMB_WIDTH * heightRatio);
}

/**
 * Render a scene preview, or resolve to null when nothing could be drawn.
 * Never rejects. Cached by `id`.
 */
export async function sceneThumbnail(id: string, state: SceneState): Promise<string | null> {
  const cached = cache.get(id);
  if (cached !== undefined) return cached;
  const gl = ensureRenderer();
  if (!gl || !stage || !camera) return null;

  const group = new THREE.Group();
  const owned: THREE.Object3D[] = [];
  let url: string | null = null;
  try {
    await buildModels(state, gl, group);
    await buildProps(state, gl, group, owned);
    group.traverse((o) => {
      // Clones share materials with cached templates; replacing the slot on the
      // clone leaves the template's own material untouched.
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = CLAY;
    });
    const box = posedBounds(group);
    if (!box.isEmpty()) {
      stage.add(group);
      const height = frame(state, box, camera);
      gl.setSize(THUMB_WIDTH, height, false);
      gl.render(stage, camera);
      url = gl.domElement.toDataURL("image/png");
    }
  } catch {
    url = null;
  } finally {
    // Clones share geometry and materials with the cached templates, so only
    // detach them; disposing here would break the next scene using them.
    stage.remove(group);
    for (const root of owned) disposeTree(root);
  }
  cache.set(id, url);
  return url;
}

/** Free GPU memory for objects built just for this preview. */
function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    // The shared clay is reused by every preview; never dispose it.
    if (Array.isArray(material)) material.forEach((m) => m !== CLAY && m.dispose());
    else if (material !== CLAY) material?.dispose();
  });
}
