// Runs inside the dev-server page, driven by tools/render-prop-thumbs.ts.
// Renders one prop file the way the library's props_images/ look: 512 px,
// transparent, light clay, three-quarter view.
import * as THREE from "three";
import { loadModelFromURL } from "../src/models/ModelLoader";

const SIZE = 512;
let gl: THREE.WebGLRenderer | null = null;

export async function renderPropThumb(url: string): Promise<string> {
  gl ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setSize(SIZE, SIZE);
  gl.setClearColor(0x000000, 0);

  const { root } = await loadModelFromURL(url);
  const clay = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.8 });
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = clay;
  });

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2, 3, 4);
  scene.add(key, root);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.PerspectiveCamera(30, 1, sphere.radius / 100, sphere.radius * 100);
  const dist = (sphere.radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.02;
  const dir = new THREE.Vector3(0.75, 0.45, 1).normalize();
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.lookAt(sphere.center);

  gl.render(scene, camera);
  const png = gl.domElement.toDataURL("image/png");
  clay.dispose();
  root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  return png;
}
