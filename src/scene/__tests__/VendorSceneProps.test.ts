import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { convertVendorScene } from "../VendorSceneLoader";

const prop = (id: number, scale: number) => ({
  isProp: true,
  modelOrPropID: id,
  position: { x: 100, y: 0, z: 0 },
  scale: { x: scale, y: scale, z: scale },
});

describe("convertVendorScene prop scale", () => {
  it("converts a library prop's saved scale like a position (cm -> m)", () => {
    const { scene } = convertVendorScene({ sceneObjects: { a: prop(144, 100) } }, "katana");
    expect(scene.props[0].id).toBe("v144");
    expect(scene.props[0].transform.scale).toEqual([1, 1, 1]);
    expect(scene.props[0].transform.position).toEqual([1, 0, 0]);
  });

  it("maps a basic shape to a 1 m unit primitive and keeps its scale", () => {
    const { scene } = convertVendorScene({ sceneObjects: { a: prop(3, 0.5) } }, "cylinder");
    expect(scene.props[0].id).toBe("shape_cylinder");
    expect(scene.props[0].transform.scale).toEqual([0.5, 0.5, 0.5]);
  });
});

describe("convertVendorScene figure placement", () => {
  it("keeps the hip bone's saved position, which is where the scene puts the figure", () => {
    const { scene } = convertVendorScene(
      {
        sceneObjects: {
          woman: {
            isModel: true,
            modelOrPropID: 48,
            position: { x: 0, y: 0, z: 0 },
            bones: [
              {
                mixamorigHips: {
                  rotation: { x: 0.3, y: 1, z: 0 },
                  position: { x: -228.6, y: 69, z: 196.6 },
                  scale: { x: 0.91, y: 0.91, z: 0.91 },
                },
              },
            ],
          },
        },
      },
      "katana",
    );
    expect(scene.models[0].id).toBe("realistic_woman_y");
    expect(scene.models[0].rootPosition).toEqual([-228.6, 69, 196.6]);
    expect(scene.models[0].rootScale).toEqual([0.91, 0.91, 0.91]);
    expect(scene.models[0].poseSpace).toBe("absolute");
  });
});

describe("convertVendorScene animal rigs", () => {
  const animal = (bones: Record<string, object>) =>
    convertVendorScene({ sceneObjects: { a: { isModel: true, modelOrPropID: 83, bones: [bones] } } }, "cat").scene.models[0];

  it("keeps bones with no humanoid name under the rig's own name", () => {
    // Dropping the tail left it at bind and swung it through the floor.
    const model = animal({ Hips: { rotation: { x: 2 } }, Tail001: { rotation: { x: 1 } } });
    expect(Object.keys(model.pose)).toContain("Tail001");
  });

  it("places a rig without hips by its root bone (the horse's Pelvis)", () => {
    const model = animal({ Pelvis: { rotation: {}, position: { x: 0.85, y: 0.38, z: 0.71 } }, Tail: { rotation: {} } });
    expect(model.rootPosition).toEqual([0.85, 0.38, 0.71]);
  });

  it("maps scene prop ids whose file lives under another id", () => {
    const { scene } = convertVendorScene({ sceneObjects: { a: prop(191, 100) } }, "mustang");
    expect(scene.props[0].id).toBe("v60");

    const japaneseArch = convertVendorScene({ sceneObjects: { a: prop(486, 100) } }, "japanese arch");
    expect(japaneseArch.skipped).toEqual([]);
    expect(japaneseArch.scene.props[0].id).toBe("v485");
  });
});

// Reads an extracted mesh from a local asset copy (npm run assets:pull); skipped
// when the assets are not on disk, since they stream from Hugging Face.
const hasLocalAssets = existsSync(join(process.cwd(), "public/reference/library/props/custom/christmas_tree.obj"));

describe.skipIf(!hasLocalAssets)("convertVendorScene author-uploaded props", () => {
  it("loads an uploaded prop from its extracted mesh instead of skipping it", async () => {
    const { readFileSync } = await import("node:fs");
    const data = readFileSync(join(process.cwd(), "public/reference/library/props/custom/christmas_tree.obj"), "utf8");
    const { scene, skipped } = convertVendorScene(
      { sceneObjects: { a: { isProp: true, isCustomProp: true, modelOrPropID: null, name: "christmas_treeobj.obj", customPropData: data, scale: { x: 84, y: 84, z: 84 } } } },
      "tree",
    );
    expect(skipped).toEqual([]);
    expect(scene.props[0].id).toBe("custom_christmas_tree");
    expect(scene.props[0].transform.scale[0]).toBeCloseTo(0.84);
  });
});

describe("convertVendorScene groups", () => {
  it("places a group member through its group's transform", () => {
    // The group lifts and turns its members; ignoring it sank a figure 0.36 m.
    const { scene } = convertVendorScene(
      {
        sceneObjects: {
          g: { isGroup: true, sceneID: 17, position: { x: 0, y: 35, z: 0 }, rotation: { x: 0, y: Math.PI / 2, z: 0 } },
          p: { ...prop(144, 100), groupSceneID: 17 },
        },
      },
      "group",
    );
    const [x, y, z] = scene.props[0].transform.position;
    expect(y).toBeCloseTo(0.35);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(-1);
  });

  it("hides the members of a hidden group", () => {
    const { scene } = convertVendorScene(
      { sceneObjects: { g: { isGroup: true, sceneID: 3, isHidden: true }, p: { ...prop(144, 100), groupSceneID: 3 } } },
      "hidden group",
    );
    expect(scene.props[0].state?.hidden).toBe(true);
  });
});
