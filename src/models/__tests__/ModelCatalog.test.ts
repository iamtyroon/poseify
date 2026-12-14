import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  catalogueFromLocalFiles,
  loadModel,
  normaliseToMetres,
} from "../ModelCatalog";
import { DEFAULT_LOAD_CONFIG } from "../ModelLoadConfig";

describe("local model catalogue", () => {
  it("starts empty without local assets", () => {
    expect(catalogueFromLocalFiles({})).toEqual([]);
  });

  it("uses local file URLs and stable IDs without assuming provenance", () => {
    const choices = catalogueFromLocalFiles({
      "../local-models/artist_figure.fbx": "/src/local-models/artist_figure.fbx",
      "../local-models/artist_figure.GLB": "/src/local-models/artist_figure.GLB",
    });
    expect(choices).toHaveLength(2);
    expect(choices.find((model) => model.id === "artist_figure.fbx")).toMatchObject({
      name: "artist figure", family: "Local models", path: "/src/local-models/artist_figure.fbx",
    });
    expect(new Set(choices.map((model) => model.id)).size).toBe(2);
  });
});

describe("loadModel", () => {
  it("rejects a config with no local path instead of building an empty model", async () => {
    const bogus = { ...DEFAULT_LOAD_CONFIG, id: "bogus", name: "Bogus" };
    await expect(loadModel(bogus)).rejects.toThrow(/no local file/i);
  });
});

describe("normaliseToMetres", () => {
  it("leaves an already-metre-scale figure alone", () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.75, 0.3)));
    expect(normaliseToMetres(root)).toBe(1);
  });

  it("leaves a tall animal alone rather than flattening it to human height", () => {
    // A horse is roughly 1.6 m at the withers, but a big one plus a raised
    // head clears 2 m. Rescaling that to exactly 1.75 would distort it
    // relative to a human standing beside it, so it must be left as authored.
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 0.8)));
    expect(normaliseToMetres(root)).toBe(1);
  });

  it("leaves a small creature alone rather than inflating it", () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1)));
    expect(normaliseToMetres(root)).toBe(1);
  });

  it("rescales a model authored in centimetres", () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(40, 176, 20)));
    const scale = normaliseToMetres(root);
    expect(scale).toBe(0.01);
    root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y).toBeCloseTo(1.76, 6);
  });

  it("keeps a centimetre-authored animal at its real size", () => {
    // A 42 cm cat must come out at 0.42 m, not inflated to human height.
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(17, 42, 83)));
    normaliseToMetres(root);
    root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y).toBeCloseTo(0.42, 6);
  });

  it("falls back to human height for units that are not centimetres", () => {
    // 1750 units is millimetres: x0.01 would give a 17.5 m giant.
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(400, 1750, 300)));
    expect(normaliseToMetres(root)).toBeCloseTo(1.75 / 1750, 9);
  });

  it("keeps a skin whose armature is in different units from its mesh", () => {
    // The horse FBX: mesh geometry in metres, armature scaled x100. Re-binding
    // after the rescale collapsed the skin to a point.
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 2, 1).translate(0, 1, 0);
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    const armature = new THREE.Group();
    armature.scale.setScalar(100);
    const bone = new THREE.Bone();
    armature.add(bone);
    root.add(mesh, armature);
    root.updateMatrixWorld(true);
    // Bind so the skinned result is 100x the raw geometry: ~200 units tall.
    mesh.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
    mesh.skeleton.boneInverses[0] = new THREE.Matrix4();

    normaliseToMetres(root);
    root.updateMatrixWorld(true);
    mesh.skeleton.update();
    // Top of the box, skinned into world space: ~1.75 m, not a collapsed dot.
    const top = mesh.applyBoneTransform(0, new THREE.Vector3(0, 2, 0)).applyMatrix4(mesh.matrixWorld);
    expect(top.y).toBeGreaterThan(1);
  });

  it("returns 1 for an empty model rather than dividing by zero", () => {
    expect(normaliseToMetres(new THREE.Group())).toBe(1);
  });
});


