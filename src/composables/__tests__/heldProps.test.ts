// Props held in a figure's hand, driven through the real usePosing. Only the
// WebGL viewport, the pointer picking and the model download are faked.

import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({ joint: "RightHand", click: (_event: unknown): unknown => undefined, scene: null as unknown, gizmo: null as unknown }));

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
      start(): void { fakes.scene = this.scene; }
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

vi.mock("../../scene/ObjectState", async (original) => {
  const real = await original<typeof import("../../scene/ObjectState")>();
  return {
    ...real,
    ObjectController: class extends real.ObjectController {
      constructor(...args: ConstructorParameters<typeof real.ObjectController>) {
        super(...args);
        fakes.gizmo = this;
      }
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

async function openWithTwoFigures(): Promise<void> {
  vi.stubGlobal("window", {});
  posing = usePosing();
  posing.mount.value = {} as HTMLDivElement;
  posing.init();
  for (const config of MODEL_CATALOG.slice(0, 2)) await posing.attachModel(config);
  posing.setActive(posing.models.value[1].instanceId);
}

beforeEach(openWithTwoFigures);

/** Drag the object gizmo by a world-space offset, as the pointer does. */
function drag(by: THREE.Vector3): void {
  const gizmo = fakes.gizmo as { mode: string; pivot: THREE.Object3D; applyPivotTransform(): void };
  gizmo.pivot.position.add(by);
  gizmo.applyPivotTransform();
  posing.commit();
}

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

describe("moving a held prop with the gizmo", () => {
  it("follows the pointer in metres and survives undo, redo and reopening", async () => {
    const sword = holdSword();
    posing.selectObject(sword.id);
    const wanted = world(sword.root).position.add(new THREE.Vector3(0.3, 0.2, -0.1));
    drag(new THREE.Vector3(0.3, 0.2, -0.1));
    const now = () => world(posing.props.value[0].root).position.distanceTo(wanted);
    expect(now()).toBeLessThan(1e-3);
    posing.undo();
    await settle();
    posing.redo();
    await settle();
    expect(now()).toBeLessThan(1e-3);
    const text = sceneToJson(posing.captureScene());
    await posing.importSceneFile({ text: async () => text } as File);
    expect(now()).toBeLessThan(1e-3);
    expect(holder(posing.props.value[0].root)).toBe(1);
  });
});

describe("graphics memory", () => {
  /** Count how many of an object's geometries and materials are released. */
  function watchRelease(root: THREE.Object3D) {
    let left = 0;
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const part of [o.geometry, o.material as THREE.Material]) {
        left += 1;
        part.addEventListener("dispose", () => { left -= 1; });
      }
    });
    expect(left).toBeGreaterThan(0);
    return () => left;
  }

  it("is released when a figure or prop is removed", () => {
    const sword = holdSword();
    const [, figure] = posing.models.value;
    const prop = watchRelease(sword.root);
    posing.removeProp(sword.id);
    expect(prop()).toBe(0);
    const body = watchRelease(figure.root);
    posing.removeModel(figure.instanceId);
    expect(body()).toBe(0);
  });

  it("is released when a figure is swapped or another scene is opened", async () => {
    const [first, second] = posing.models.value;
    const swapped = watchRelease(first.root);
    const replaced = watchRelease(second.root);
    const text = sceneToJson(posing.captureScene());
    posing.selectObject(first.instanceId);
    await posing.swapSelectedModel(MODEL_CATALOG[3]);
    expect(swapped()).toBe(0);
    await posing.importSceneFile({ text: async () => text } as File);
    expect(replaced()).toBe(0);
  });
});

// ------------------------------------------------- any order of actions (tear)

const ACTIONS = [
  "addProp", "hold", "detach", "moveProp", "deleteProp", "duplicateProp", "turnHips",
  "addFigure", "swapFigure", "duplicateFigure", "removeFigure",
] as const;
const step = gen.record({ action: gen.constantFrom(...ACTIONS), prop: gen.int(0, 3), figure: gen.int(0, 3) });
type Step = { action: (typeof ACTIONS)[number]; prop: number; figure: number };

/** Do one editor action. False when there is nothing to do it to. */
async function perform({ action, prop: p, figure: f }: Step): Promise<boolean> {
  const { models, props } = posing;
  const prop = props.value[p % props.value.length];
  const figure = models.value[f % models.value.length];
  switch (action) {
    case "addProp":
      return !!posing.addProp(findProp("sword")!);
    case "addFigure":
      if (models.value.length > 3) return false;
      return !!(await posing.attachModel(MODEL_CATALOG[f]));
    case "deleteProp":
      if (!prop) return false;
      posing.removeProp(prop.id);
      return true;
    case "moveProp":
      if (!prop) return false;
      posing.selectObject(prop.id);
      drag(new THREE.Vector3(0.2, 0.1, 0));
      return true;
    case "duplicateProp":
      if (!prop) return false;
      posing.selectObject(prop.id);
      posing.duplicateSelectedObject();
      return true;
    case "detach":
      return !!prop?.attach && posing.toggleAttachToJoint(prop.id);
    case "hold":
      if (!prop || prop.attach || !figure) return false;
      posing.setActive(figure.instanceId);
      posing.toggleAttachToJoint(prop.id);
      fakes.click({ clientX: 0, clientY: 0 });
      return true;
  }
  if (!figure) return false;
  posing.setActive(figure.instanceId);
  posing.selectObject(figure.instanceId);
  if (action === "removeFigure") posing.removeModel(figure.instanceId);
  else if (action === "duplicateFigure") {
    if (models.value.length > 3) return false;
    posing.duplicateSelectedObject();
  } else if (action === "swapFigure") {
    // Swapping for the same model changes nothing, so it is not an undo step.
    await posing.swapSelectedModel(MODEL_CATALOG.filter((m) => m.id !== figure.config.id)[f]);
  } else {
    figure.skeleton.rotateBone("Hips", new THREE.Euler(0, 0.4, 0.2));
    posing.commit();
  }
  return true;
}

/** What the artist sees: every figure and prop, where it is, and who holds it. */
function look() {
  (fakes.scene as THREE.Scene).updateMatrixWorld(true);
  return {
    figures: posing.models.value.map((m) => ({
      id: m.config.id, at: [...m.root.matrixWorld.elements, ...m.skeleton.getBone("RightHand")!.matrixWorld.elements],
    })),
    props: posing.props.value.map((p) => ({ holder: holder(p.root), bone: p.attach?.bone ?? null, at: p.root.matrixWorld.elements.slice() })),
  };
}

function expectSame(actual: ReturnType<typeof look>, expected: ReturnType<typeof look>, when: string): void {
  const names = (l: typeof actual) => ({ figures: l.figures.map((m) => m.id), props: l.props.map(({ holder: h, bone }) => ({ h, bone })) });
  expect(names(actual), when).toEqual(names(expected));
  const numbers = (l: typeof actual) => [...l.figures, ...l.props].flatMap((o) => o.at);
  const wanted = numbers(expected);
  const off = Math.max(0, ...numbers(actual).map((n, i) => Math.abs(n - wanted[i])));
  expect(off, `${when}: something moved`).toBeLessThan(1e-3);
}

function expectNothingLost(): void {
  let swords = 0;
  (fakes.scene as THREE.Scene).traverse((o) => { if (o.name === "prop_sword") swords += 1; });
  expect(swords, "props in the scene match the list").toBe(posing.props.value.length);
  for (const p of posing.props.value) {
    expect(isInScene(p.root), "every listed prop is in the scene").toBe(true);
    expect(holder(p.root) >= 0, "a prop is marked held exactly when a figure holds it").toBe(!!p.attach);
  }
}

propTest(
  "no order of actions loses, moves or re-homes a prop",
  { timeout: 120_000 },
  property(gen.array(step, { minLength: 1, maxLength: 10 }), async (steps) => {
    await openWithTwoFigures();
    for (const next of steps as Step[]) {
      const before = look();
      if (!(await perform(next))) continue;
      expectNothingLost();
      const after = look();
      posing.undo();
      await settle();
      expectNothingLost();
      expectSame(look(), before, `undo ${next.action}`);
      posing.redo();
      await settle();
      expectSame(look(), after, `redo ${next.action}`);
    }
    const saved = look();
    const text = sceneToJson(posing.captureScene());
    await posing.importSceneFile({ text: async () => text } as File);
    expectSame(look(), saved, "save and reopen");
  }),
);

propTest(
  "acting while an undo is still loading loses nothing",
  { timeout: 120_000 },
  property(gen.array(step, { minLength: 1, maxLength: 4 }), step, async (steps, during) => {
    await openWithTwoFigures();
    for (const next of steps as Step[]) await perform(next);
    posing.undo();
    await perform(during as Step);
    await settle();
    expectNothingLost();
    const after = look();
    posing.undo();
    await settle();
    posing.redo();
    await settle();
    expectSame(look(), after, `undo and redo after ${(during as Step).action}`);
  }),
);
