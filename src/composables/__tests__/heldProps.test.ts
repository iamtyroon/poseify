// Props held in a figure's hand, driven through the real usePosing. Only the
// WebGL viewport, the pointer picking and the model download are faked.

import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({ joint: "RightHand", click: (_event: unknown): unknown => undefined }));

vi.mock("vue", async (original) => ({ ...(await original<typeof import("vue")>()), onBeforeUnmount: () => {} }));

vi.mock("../../renderer/Viewport", async () => {
  const three = await import("three");
  return {
    Viewport: class {
      scene = new three.Scene();
      camera = new three.PerspectiveCamera();
      controls = { target: new three.Vector3(), enabled: true, update: () => {} };
      renderer = {
        domElement: {
          style: {}, addEventListener: () => {}, removeEventListener: () => {},
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        },
      };
      environment = {
        getFov: () => 50, setFov: () => {}, getLight: () => ({}), setLight: () => {}, getGrid: () => ({}), setGrid: () => {},
      };
      start(): void {}
    },
  };
});

vi.mock("../../posing/PoseController", async () => {
  const three = await import("three");
  return {
    PoseController: class {
      helper = new three.Group();
      set onViewportClick(handler: (event: unknown) => unknown) { fakes.click = handler; }
      setSkeleton(): void {}
    },
  };
});

vi.mock("../../posing/JointHandles", async () => {
  const three = await import("three");
  return {
    JointHandles: class {
      object = new three.Group();
      setSkeleton(): void {}
      setVisible(): void {}
      setHighlighted(): void {}
      pickBone(): string { return fakes.joint; }
    },
  };
});

vi.mock("../../models/ModelCatalog", async (original) => {
  const { buildFixture } = await import("../../posing/__tests__/posingFixtures");
  return {
    ...(await original<typeof import("../../models/ModelCatalog")>()),
    // Like the library's figures: built in centimetres, scaled down to metres.
    loadModel: async () => {
      const rig = buildFixture({ scale: 100 });
      for (const child of rig.root.children) child.scale.setScalar(0.01);
      rig.root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
      });
      return rig;
    },
  };
});

import { MODEL_CATALOG } from "../../models/ModelCatalog";
import { findProp } from "../../props/PropCatalog";
import { parseScene, sceneToJson } from "../../scene/Scene";
import { usePosing } from "../usePosing";

type Posing = ReturnType<typeof usePosing>;
let posing: Posing;

/** Let queued scene rebuilds finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const world = (object: THREE.Object3D) => {
  object.updateWorldMatrix(true, false);
  return {
    position: object.getWorldPosition(new THREE.Vector3()),
    scale: object.getWorldScale(new THREE.Vector3()).x,
  };
};

const isInScene = (object: THREE.Object3D): boolean => {
  let top = object;
  while (top.parent) top = top.parent;
  return (top as THREE.Scene).isScene === true;
};

/** Which figure (by place in the scene) is holding the prop, or -1. */
const holder = (prop: THREE.Object3D): number =>
  posing.models.value.findIndex((m) => m.root.getObjectById(prop.id) !== undefined);

/** Add a sword and pin it to the active figure's right hand. */
function holdSword() {
  const sword = posing.addProp(findProp("sword")!)!;
  posing.toggleAttachToJoint(sword.id);
  fakes.click({ clientX: 0, clientY: 0 });
  expect(sword.attach?.bone).toBe("RightHand");
  return sword;
}

beforeEach(async () => {
  vi.stubGlobal("window", {});
  posing = usePosing();
  posing.mount.value = {} as HTMLDivElement;
  posing.init();
  for (const config of MODEL_CATALOG.slice(0, 2)) await posing.attachModel(config);
  posing.setActive(posing.models.value[1].instanceId);
});

describe("a prop held by a figure", () => {
  it("leaves the scene when it is deleted", () => {
    const sword = holdSword();
    posing.removeProp(sword.id);
    expect(isInScene(sword.root)).toBe(false);
  });

  it("stays where it is, at its own size, when detached", () => {
    const sword = holdSword();
    const before = world(sword.root);
    posing.toggleAttachToJoint(sword.id);
    const after = world(sword.root);
    expect(holder(sword.root)).toBe(-1);
    expect(isInScene(sword.root)).toBe(true);
    expect(after.position.distanceTo(before.position)).toBeLessThan(1e-4);
    expect(after.scale).toBeCloseTo(before.scale, 4);
  });

  it("is still held by the same figure after undo and redo", async () => {
    holdSword();
    posing.addProp(findProp("ball")!);
    posing.undo();
    await settle();
    expect(holder(posing.props.value[0].root)).toBe(1);
    posing.redo();
    await settle();
    expect(holder(posing.props.value[0].root)).toBe(1);
  });

  it("is still held by the same figure in a saved and reopened scene", async () => {
    const before = world(holdSword().root);
    const text = sceneToJson(posing.captureScene());
    expect(parseScene(text)!.props[0].attach?.model).toBe(1);
    await posing.importSceneFile({ text: async () => text } as File);
    const reopened = posing.props.value[0].root;
    expect(holder(reopened)).toBe(1);
    expect(world(reopened).position.distanceTo(before.position)).toBeLessThan(1e-4);
  });

  it("goes to the first figure with the joint in scenes saved before figures were recorded", async () => {
    holdSword();
    const scene = posing.captureScene();
    delete scene.props[0].attach!.model;
    await posing.importSceneFile({ text: async () => sceneToJson(scene) } as File);
    expect(holder(posing.props.value[0].root)).toBe(0);
  });

  it("is put down, not lost, when its figure is removed", async () => {
    const sword = holdSword();
    const before = world(sword.root);
    posing.removeModel(posing.models.value[1].instanceId);
    expect(isInScene(sword.root)).toBe(true);
    expect(sword.attach).toBeNull();
    expect(world(sword.root).position.distanceTo(before.position)).toBeLessThan(1e-4);
    posing.undo();
    await settle();
    expect(holder(posing.props.value[0].root)).toBe(1);
  });

  it("is copied beside the original at the same size", () => {
    const sword = holdSword();
    const before = world(sword.root);
    posing.selectObject(sword.id);
    posing.duplicateSelectedObject();
    const copy = world(posing.props.value[1].root);
    expect(copy.scale).toBeCloseTo(before.scale, 4);
    expect(copy.position.distanceTo(before.position)).toBeLessThan(2);
  });
});
