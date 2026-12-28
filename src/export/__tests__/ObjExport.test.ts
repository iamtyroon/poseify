import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { exportObj } from "../ObjExport";
import {
  buildFixture,
  makeSkeleton,
} from "../../posing/__tests__/posingFixtures";

/** Weight every vertex to whichever index the Head bone occupies. */
function weightToHead(
  bones: Map<string, THREE.Bone>,
  boneName: string,
): number {
  return [...bones.values()].findIndex((b) => b.name === boneName);
}

function triangleGeometry(boneIndex: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([0, 1.4, 0, 0.2, 1.4, 0, 0.1, 1.2, 0], 3),
  );
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2),
  );
  // Every vertex fully weighted to the head bone.
  const idx = new Uint16Array(12);
  const w = new Float32Array(12);
  for (let i = 0; i < 3; i++) {
    idx[i * 4] = boneIndex;
    w[i * 4] = 1;
  }
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(w, 4));
  return geometry;
}

/** A minimal skinned mesh with one triangle bound to a contract rig. */
function skinnedTriangle(): THREE.Group {
  const { root, bones } = buildFixture();
  const skeleton = new THREE.Skeleton([...bones.values()]);
  const mesh = new THREE.SkinnedMesh(
    triangleGeometry(weightToHead(bones, "Head")),
    new THREE.MeshBasicMaterial(),
  );
  mesh.name = "body";
  mesh.frustumCulled = false;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton);
  return root;
}

function parseVertices(obj: string): THREE.Vector3[] {
  return obj
    .split("\n")
    .filter((l) => l.startsWith("v "))
    .map((l) => {
      const parts = l.split(/\s+/);
      return new THREE.Vector3(
        Number(parts[1]),
        Number(parts[2]),
        Number(parts[3]),
      );
    });
}

describe("exportObj", () => {
  it("emits vertices and faces for a skinned mesh", async () => {
    const obj = await exportObj(skinnedTriangle());
    expect(obj).toContain("# Poseify export");
    expect((obj.match(/^v /gm) ?? [])).toHaveLength(3);
    expect((obj.match(/^f /gm) ?? [])).toHaveLength(1);
  });

  it("uses 1-based indices in faces, as OBJ requires", async () => {
    const obj = await exportObj(skinnedTriangle());
    const face = obj.split("\n").find((l) => l.startsWith("f "))!;
    const indices = face
      .slice(2)
      .split(" ")
      .map((n) => Number(n.split("/")[0]));
    expect(indices).toEqual([1, 2, 3]);
  });

  it("bakes the pose: rotating a bone moves the exported vertices", async () => {
    const restVerts = parseVertices(await exportObj(skinnedTriangle()));

    const { root, bones } = buildFixture();
    const skeleton = new THREE.Skeleton([...bones.values()]);
    const mesh = new THREE.SkinnedMesh(
      triangleGeometry(weightToHead(bones, "Head")),
      new THREE.MeshBasicMaterial(),
    );
    mesh.frustumCulled = false;
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(skeleton);

    // Rotate the head bone, which owns every vertex.
    const head = bones.get("Head")!;
    head.quaternion.setFromEuler(new THREE.Euler(0, 0, 1.0));
    root.updateMatrixWorld(true);
    mesh.skeleton.update();

    const posedVerts = parseVertices(await exportObj(root));
    // 3 cm above the head joint, turned by 1 radian.
    expect(restVerts[0].distanceTo(posedVerts[0])).toBeCloseTo(2 * 0.03 * Math.sin(0.5), 5);
  });

  it("writes each vertex where the posed skin puts it", async () => {
    // Two bones, 1 m apart, and one vertex 1 m above the upper one.
    const lower = new THREE.Bone();
    const upper = new THREE.Bone();
    upper.position.y = 1;
    lower.add(upper);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0, 2, 0], 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.add(lower);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([lower, upper]));

    const expectVertices = async (expected: number[][]) =>
      parseVertices(await exportObj(mesh)).forEach((v, i) =>
        expect(v.distanceTo(new THREE.Vector3(...expected[i]))).toBeLessThan(1e-5));
    await expectVertices([[0, 0, 0], [0, 1, 0], [0, 2, 0]]);
    upper.rotation.z = Math.PI / 2;
    await expectVertices([[0, 0, 0], [0, 1, 0], [-1, 1, 0]]);
  });

  it("writes the same digits as three.js and toFixed would", async () => {
    const count = 3000;
    const wave = (i: number): number => Math.sin(i * 12.9898) * 43758.5453 % 1;
    const bones = [0, 1, 2, 3, 4].map((i) => {
      const bone = new THREE.Bone();
      bone.position.set(wave(i), wave(i + 9), wave(i + 5));
      bone.rotation.set(wave(i + 1) * 3, wave(i + 2) * 3, wave(i + 3) * 3);
      return bone;
    });
    bones.slice(1).forEach((bone, i) => bones[i].add(bone));
    const geometry = new THREE.BufferGeometry();
    const fill = (size: number, value: (i: number) => number): number[] => Array.from({ length: count * size }, (_, i) => value(i));
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(fill(3, (i) => wave(i) * 10 ** (i % 7 - 3)), 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(fill(4, (i) => (i * 7) % 5), 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(fill(4, (i) => (i % 3 ? Math.abs(wave(i)) : 0)), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.add(bones[0]);
    mesh.position.set(3, -2, 1);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    bones[2].rotation.x += 1;
    mesh.updateMatrixWorld(true);

    const v = new THREE.Vector3();
    const expected = Array.from({ length: count }, (_, i) =>
      `v ${mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray().map((n) => Math.fround(n).toFixed(6)).join(" ")}`);
    expect((await exportObj(mesh)).split("\n").filter((l) => l.startsWith("v "))).toEqual(expected);
  });

  it("numbers vertices continuously across multiple meshes", async () => {
    const root = skinnedTriangle();
    root.add(skinnedTriangle());

    const obj = await exportObj(root);
    const faces = obj.split("\n").filter((l) => l.startsWith("f "));
    expect(faces).toHaveLength(2);
    // The second face must not restart numbering at 1.
    expect(
      faces[1]
        .slice(2)
        .split(" ")
        .map((n) => Number(n)),
    ).toEqual([4, 5, 6]);
  });

  it("uses the supplied object name", async () => {
    expect(await exportObj(skinnedTriangle(), { name: "my-pose" })).toContain(
      "o my-pose",
    );
  });

  it("handles an empty root without throwing", async () => {
    const obj = await exportObj(new THREE.Group());
    expect(obj).toContain("# Poseify export");
    expect((obj.match(/^v /gm) ?? []).length).toBe(0);
  });

  it("exports a PosableSkeleton root without error", async () => {
    expect(await exportObj(makeSkeleton().root, { name: "posed" })).toContain(
      "o posed",
    );
  });
});
