// Loads tools/mesh-kernel, written in Blood and compiled to WebAssembly. It
// does the work that touches every vertex of a posed mesh; this side only
// hands over three.js's arrays.
import * as THREE from "three";
import wasmUrl from "./mesh-kernel.wasm?url&inline";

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
  /** Widens the two numbers at `range`. */
  mesh_depth(
    points: number, pointCount: number, joints: number, jointCount: number,
    weights: number, weightCount: number, matrices: number, matrixCount: number,
    view: number, viewCount: number, range: number, rangeCount: number,
  ): void;
}

/** The longest a line can get: "v", three spaces and three 23-character numbers, and a line end. */
const VERTEX_BYTES = 76;
/** "f", three spaces, three 10-digit numbers and a line end. */
const TRIANGLE_BYTES = 35;

export interface MeshKernel {
  /** The OBJ `v` and `f` lines of a mesh as it is posed now, its vertices numbered from `first`. */
  objText(mesh: THREE.Mesh, first: number): string;
  /** `range` (nearest, farthest) widened to every vertex in front of the camera with inverse matrix `view`. */
  depth(mesh: THREE.Mesh, view: THREE.Matrix4, range: readonly [number, number]): [number, number];
}

let loading: Promise<MeshKernel> | null = null;
let loaded: MeshKernel | null = null;

/** The kernel, for code that cannot wait. Its callers await loadMeshKernel first. */
export function meshKernel(): MeshKernel {
  if (!loaded) throw new Error("The mesh kernel is not loaded yet.");
  return loaded;
}

export function loadMeshKernel(): Promise<MeshKernel> {
  loading ??= (async () => {
    const bytes = await (await fetch(wasmUrl)).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes);
    const wasm = instance.exports as unknown as Exports;
    wasm.__wasm_call_ctors();
    loaded = {
      objText: (mesh, first) => objText(wasm, mesh, first),
      depth: (mesh, view, range) => depth(wasm, mesh, view, range),
    };
    return loaded;
  })().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** Runs `work` with a way to take blocks of the kernel's memory, all freed afterwards. */
function withMemory<T>(wasm: Exports, work: (take: (bytes: number) => number) => T): T {
  const used: [at: number, bytes: number][] = [];
  try {
    return work((bytes) => {
      if (bytes === 0) return 0;
      const at = wasm.blood_alloc(bytes, 16) >>> 0;
      if (at === 0) throw new Error("Not enough memory to export this scene.");
      used.push([at, bytes]);
      return at;
    });
  } finally {
    for (const [at, bytes] of used) wasm.blood_free(at, bytes);
  }
}

/**
 * Takes memory for a mesh's vertices and pose. Call `fill` once every other
 * block is taken: taking one can move the memory.
 */
function takePose(wasm: Exports, mesh: THREE.Mesh, take: (bytes: number) => number) {
  const { geometry } = mesh;
  const pointCount = geometry.getAttribute("position").count * 3;
  const matrices = [...mesh.matrixWorld.elements];
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  if (skinned) {
    matrices.push(...skinned.bindMatrix.elements, ...skinned.bindMatrixInverse.elements);
    const { bones, boneInverses } = skinned.skeleton;
    const m = new THREE.Matrix4();
    bones.forEach((bone, i) => matrices.push(...m.multiplyMatrices(bone.matrixWorld, boneInverses[i]).elements));
  }
  const skinCount = skinned ? (pointCount / 3) * 4 : 0;
  const points = take(pointCount * 4);
  const joints = take(skinCount * 2);
  const weights = take(skinCount * 4);
  const matrixAt = take(matrices.length * 8);
  return {
    points: [points, pointCount] as const,
    skin: [joints, skinCount, weights, skinCount, matrixAt, matrices.length] as const,
    fill(): void {
      const { buffer } = wasm.memory;
      fillPoints(new Float32Array(buffer, points, pointCount), mesh);
      if (skinned) {
        fill(new Uint16Array(buffer, joints, skinCount), geometry.getAttribute("skinIndex"));
        fill(new Float32Array(buffer, weights, skinCount), geometry.getAttribute("skinWeight"));
      }
      new Float64Array(buffer, matrixAt, matrices.length).set(matrices);
    },
  };
}

function objText(wasm: Exports, mesh: THREE.Mesh, first: number): string {
  const count = mesh.geometry.getAttribute("position").count;
  const index = mesh.geometry.getIndex();
  const corners = index ? index.count : count;
  const outSize = count * VERTEX_BYTES + Math.floor(corners / 3) * TRIANGLE_BYTES;
  return withMemory(wasm, (take) => {
    const pose = takePose(wasm, mesh, take);
    const trianglesAt = take(corners * 4);
    const out = take(outSize);
    pose.fill();
    const triangles = new Uint32Array(wasm.memory.buffer, trianglesAt, corners);
    if (index) triangles.set(index.array.subarray(0, corners));
    else for (let i = 0; i < corners; i += 1) triangles[i] = i;
    const size = wasm.mesh_text(...pose.points, trianglesAt, corners, ...pose.skin, first, out, outSize) >>> 0;
    return new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, out, size));
  });
}

function depth(wasm: Exports, mesh: THREE.Mesh, view: THREE.Matrix4, range: readonly [number, number]): [number, number] {
  return withMemory(wasm, (take) => {
    const pose = takePose(wasm, mesh, take);
    const viewAt = take(16 * 8);
    const rangeAt = take(2 * 8);
    pose.fill();
    new Float64Array(wasm.memory.buffer, viewAt, 16).set(view.elements);
    new Float64Array(wasm.memory.buffer, rangeAt, 2).set(range);
    wasm.mesh_depth(...pose.points, ...pose.skin, viewAt, 16, rangeAt, 2);
    const [near, far] = new Float64Array(wasm.memory.buffer, rangeAt, 2);
    return [near, far];
  });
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

/** Rest positions, with any morph targets applied; the kernel does the skinning. */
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
