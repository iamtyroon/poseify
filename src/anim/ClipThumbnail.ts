import * as THREE from "three";
import { loadModel, type CatalogEntry } from "../models/ModelCatalog";
import { PosableSkeleton } from "../posing/PosableSkeleton";
import type { ClipFrame } from "./Clip";

// Matches the shipped Poseify animation GIFs: 256px, black, front-on mannequin.
const SIZE = 256;
const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let source: Promise<{ root: THREE.Object3D; skeleton: PosableSkeleton } | null> | null = null;

function initRenderer(): boolean {
  if (renderer) return true;
  const canvas = document.createElement("canvas");
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    return false;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 1);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 2));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(1, 3, 4);
  scene.add(key);
  camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  return true;
}

/** Render one clip frame on the catalogue's real mesh instead of a stick figure. */
export function clipThumbnail(config: CatalogEntry, id: string, frame: ClipFrame): Promise<string | null> {
  const key = `${config.id}:${id}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  const existing = pending.get(key);
  if (existing) return existing;

  const task = (async () => {
    if (!initRenderer() || !renderer || !scene || !camera) return null;
    source ??= loadModel(config)
      .then(({ root }) => {
        const skeleton = new PosableSkeleton(root, config, { bindHands: true });
        return skeleton.isValid ? { root, skeleton } : null;
      })
      .catch(() => null);
    const preview = await source;
    if (!preview) return null;

    const { root, skeleton } = preview;
    skeleton.applyPose(frame.rotations);
    root.updateMatrixWorld(true);
    // Frame the bones, not the mesh: a skinned mesh's bounds ignore the pose.
    const box = new THREE.Box3();
    root.traverse((o) => {
      if (o instanceof THREE.Bone) box.expandByPoint(o.getWorldPosition(new THREE.Vector3()));
    });
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.56;
    const dist = radius / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(center.x, center.y + radius * 0.15, center.z + dist);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    if (root.parent !== scene) scene.add(root);
    renderer.render(scene, camera);
    const image = renderer.domElement.toDataURL("image/png");
    cache.set(key, image);
    return image;
  })()
    .catch(() => null)
    .finally(() => pending.delete(key));

  pending.set(key, task);
  return task;
}
