// Loads the OBJ writer: tools/obj-writer, written in Blood and compiled to
// WebAssembly. It poses the vertices and writes the text; this side only
// hands over three.js's arrays.
import * as THREE from "three";
import wasmUrl from "./obj-writer.wasm?url&inline";

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  blood_alloc(bytes: number, align: number): number;
  blood_free(at: number, bytes: number): void;
  /** Each array is a pointer and a length. Returns the bytes written to `out`. */
  mesh_text(
    points: number, pointCount: number, triangles: number, triangleCount: number,
    joints: number, jointCount: number, weights: number, weightCount: number,
    matrices: number, matrixCount: number, first: number, out: number, outSize: number,
  ): number;
}

/** The longest a line can get: "v", three spaces and three 23-character numbers, and a line end. */
const VERTEX_BYTES = 76;
/** "f", three spaces, three 10-digit numbers and a line end. */
const TRIANGLE_BYTES = 35;

export type ObjWriter = (mesh: THREE.Mesh, first: number) => string;

let loading: Promise<ObjWriter> | null = null;

export function loadObjWriter(): Promise<ObjWriter> {
  loading ??= (async () => {
    const bytes = await (await fetch(wasmUrl)).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes);
    const wasm = instance.exports as unknown as Exports;
    wasm.__wasm_call_ctors();
    return (mesh: THREE.Mesh, first: number) => write(wasm, mesh, first);
  })().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** The `v` and `f` lines of a mesh as it is posed now, its vertices numbered from `first`. */
function write(wasm: Exports, mesh: THREE.Mesh, first: number): string {
  const { geometry } = mesh;
  const count = geometry.getAttribute("position").count;
  const index = geometry.getIndex();
  const corners = index ? index.count : count;
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;

  const used: [at: number, bytes: number][] = [];
  const take = (bytes: number): number => {
    if (bytes === 0) return 0;
    const at = wasm.blood_alloc(bytes, 16) >>> 0;
    if (at === 0) throw new Error("Not enough memory to export this scene as OBJ.");
    used.push([at, bytes]);
    return at;
  };
  try {
    const matrices = [...mesh.matrixWorld.elements];
    if (skinned) {
      matrices.push(...skinned.bindMatrix.elements, ...skinned.bindMatrixInverse.elements);
      const { bones, boneInverses } = skinned.skeleton;
      const m = new THREE.Matrix4();
      bones.forEach((bone, i) => matrices.push(...m.multiplyMatrices(bone.matrixWorld, boneInverses[i]).elements));
    }
    const skinCount = skinned ? count * 4 : 0;
    const outSize = count * VERTEX_BYTES + Math.floor(corners / 3) * TRIANGLE_BYTES;
    // Every block is taken before any is filled: taking one can move the memory.
    const at = {
      points: take(count * 12), triangles: take(corners * 4), joints: take(skinCount * 2),
      weights: take(skinCount * 4), matrices: take(matrices.length * 8), out: take(outSize),
    };
    const { buffer } = wasm.memory;
    fillPoints(new Float32Array(buffer, at.points, count * 3), mesh);
    const triangles = new Uint32Array(buffer, at.triangles, corners);
    if (index) triangles.set(index.array.subarray(0, corners));
    else for (let i = 0; i < corners; i += 1) triangles[i] = i;
    if (skinned) {
      fill(new Uint16Array(buffer, at.joints, skinCount), geometry.getAttribute("skinIndex"));
      fill(new Float32Array(buffer, at.weights, skinCount), geometry.getAttribute("skinWeight"));
    }
    new Float64Array(buffer, at.matrices, matrices.length).set(matrices);

    const size = wasm.mesh_text(
      at.points, count * 3, at.triangles, corners, at.joints, skinCount, at.weights, skinCount,
      at.matrices, matrices.length, first, at.out, outSize,
    ) >>> 0;
    return new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at.out, size));
  } finally {
    for (const [at, bytes] of used) wasm.blood_free(at, bytes);
  }
}

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** Copy an attribute, reading value by value when it is packed or interleaved. */
function fill(target: Float32Array | Uint16Array, from: Attribute): void {
  if (from instanceof THREE.BufferAttribute && !from.normalized) {
    target.set(from.array.subarray(0, target.length));
    return;
  }
  for (let i = 0; i < target.length; i += 1) target[i] = from.getComponent(Math.floor(i / from.itemSize), i % from.itemSize);
}

/** Rest positions, with any morph targets applied; the writer does the skinning. */
function fillPoints(target: Float32Array, mesh: THREE.Mesh): void {
  if (!mesh.morphTargetInfluences) {
    fill(target, mesh.geometry.getAttribute("position"));
    return;
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < target.length / 3; i += 1) {
    THREE.Mesh.prototype.getVertexPosition.call(mesh, i, v).toArray(target, i * 3);
  }
}
