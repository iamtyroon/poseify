import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { exportSceneGlb } from "../GlbExport";

beforeAll(() => {
  // The browser's FileReader, as far as GLTFExporter uses it.
  vi.stubGlobal("FileReader", class {
    result: ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob): void {
      void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
    }
  });
  vi.stubGlobal("self", globalThis);
});

/** Two bones 1 m apart in a figure that stands at x = 2; one triangle on the upper bone. */
function figure() {
  const lower = new THREE.Bone();
  const upper = new THREE.Bone();
  upper.position.y = 1;
  lower.add(upper);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 0, 0, 2, 0, 0.5, 1, 0], 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ color: "#ff0000" }));
  mesh.add(lower);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([lower, upper]));
  const root = new THREE.Group().add(mesh);
  root.position.x = 2;
  return { root, upper };
}

async function reopen(sources: { name: string; root: THREE.Object3D }[]): Promise<THREE.Mesh[]> {
  const { scene } = await new GLTFLoader().parseAsync(await exportSceneGlb(sources), "");
  const meshes: THREE.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  return meshes;
}

const vector = (mesh: THREE.Mesh, name: string, i: number) =>
  new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes[name], i).toArray().map((n) => Math.round(n * 1e4) / 1e4 + 0);

describe("exportSceneGlb", () => {
  it("bakes the pose, place and colour, and turns the normals with the pose", async () => {
    const { root, upper } = figure();
    upper.rotation.z = Math.PI / 2;
    const [mesh] = await reopen([{ name: "figure", root }]);
    expect(vector(mesh, "position", 1)).toEqual([1, 1, 0]);
    expect(vector(mesh, "position", 2)).toEqual([2, 1.5, 0]);
    expect(vector(mesh, "normal", 0)).toEqual([0, 1, 0]);
    expect((mesh.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("ff0000");
  });

  it("holds figures and props together, and leaves hidden ones out", async () => {
    const box = () => new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    const hidden = box();
    hidden.visible = false;
    expect(await reopen([{ name: "a", root: figure().root }, { name: "b", root: box() }, { name: "c", root: hidden }])).toHaveLength(2);
  });
});
