// Visible joint handles, and the pick-a-joint mode that Attach to Joint uses.
//
// Poseify has always picked bones invisibly: PoseController raycasts to bone
// world positions with a distance tolerance, so there is nothing to click.
// That works for posing but it cannot express "attach this prop to that joint"
// — the user needs to see which joint they are about to choose.
//
// the reference library solves this by rendering a sphere on every joint and blinking them
// while attach mode is live. Same idea here, minus the blink: a real click
// target per bone, sized from the model's own gizmo tuning so a chibi and a
// brute both get handles you can actually hit.
//
// Framework-free and Three-only, like PoseController and ObjectController, so
// it can be unit tested without a renderer.

import * as THREE from "three";
import type { PosableSkeleton } from "./PosableSkeleton";

/**
 * Handle radius per unit of gizmoSize, as a fraction of the torso chain length.
 * Torso length (Hips..Head summed bone by bone) is pose-invariant, so handles
 * keep one size while the spine bends, and scale with the model. With the
 * default tuning (body 3, hand 1, hips 6) this gives the posemy.art look:
 * even body joints, tiny finger dots, a double-size root.
 */
const RADIUS_PER_SIZE = 0.011;
const TORSO_CHAIN = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"];
/** Torso length used when a rig has no humanoid spine (horse, props). */
const FALLBACK_TORSO = 0.6;
/** Joints that get the grey backplate: the ones dragged as IK limbs. */
const BACKPLATE_BONE = /^(Hips|(Left|Right)(Arm|ForeArm|Leg|Foot))$/;
/** Finger joints sit ~1.5cm apart, so their dots shrink below the wrist's. */
const FINGER_BONE = /^(Left|Right)Hand\D+\d$/;
const FINGER_SCALE = 0.6;
/** Extra hit margin around a handle, in NDC y units (~5px on a 700px view). */
const PICK_SLACK = 0.015;
/** Backplate width as a multiple of the handle radius. */
const BACKPLATE_SCALE = 3.4;

type HandleColor = "left" | "right" | "center" | "hips" | "highlight";

export interface JointHandlesOptions {
  /**
   * Bones that never get a handle. Left to the caller because the right set
   * depends on the model: a permanently oversized hips handle obscures the
   * pelvis on every figure.
   */
  exclude?: readonly string[];
}

export interface ScreenTarget {
  name: string;
  /** World position. */
  position: THREE.Vector3;
  /** World radius of what is drawn there; 0 for an invisible joint. */
  radius: number;
}

/**
 * Target under the pointer, or null.
 *
 * Measured on screen, not in world space: a world-space ray distance favours
 * targets nearer the camera and let a click on one finger select the next.
 * A target is hit within its projected radius plus `slack` (NDC y units);
 * among overlapping hits the nearest centre wins.
 */
export function pickOnScreen(
  raycaster: THREE.Raycaster,
  targets: Iterable<ScreenTarget>,
  slack: number,
): string | null {
  const camera = raycaster.camera;
  const aspect = (camera as THREE.PerspectiveCamera).aspect ?? 1;
  // Any point along the ray projects to the pointer's NDC position.
  const pointer = raycaster.ray.at(1, new THREE.Vector3()).project(camera);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const centre = new THREE.Vector3();
  const edge = new THREE.Vector3();
  let best: { name: string; distance: number } | null = null;
  for (const { name, position, radius: worldRadius } of targets) {
    edge.copy(position).addScaledVector(right, worldRadius).project(camera);
    centre.copy(position).project(camera);
    if (centre.z > 1) continue;
    // NDC x scaled by aspect so distances are in the same units as y.
    const radius = Math.abs(edge.x - centre.x) * aspect;
    const distance = Math.hypot((pointer.x - centre.x) * aspect, pointer.y - centre.y);
    if (distance < radius + slack && (!best || distance < best.distance)) {
      best = { name, distance };
    }
  }
  return best?.name ?? null;
}

/**
 * A sphere per poseable bone, plus picking for attach mode.
 *
 * Handles are parented to the scene, not to the bones: a handle is UI, and UI
 * parented into a rig gets dragged along by every pose edit and would need
 * re-parenting on each commit. Instead they follow bone world positions once
 * per frame, which keeps them correct through FK, IK and group edits alike.
 */
export class JointHandles {
  private readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly backplate: THREE.SpriteMaterial;
  private readonly materials: Record<HandleColor, THREE.MeshStandardMaterial>;
  private skeleton: PosableSkeleton | null = null;
  private visible = false;
  private highlighted = false;

  /** Fired when the user clicks a handle while attach mode is active. */
  onPick: ((boneName: string) => void) | null = null;

  constructor(options: JointHandlesOptions = {}) {
    this.group.name = "JointHandles";
    this.group.visible = false;
    // Faceted low-poly ball: reads as a joint from any angle, unlike a disc.
    this.geometry = new THREE.DodecahedronGeometry(1, 0);
    // Screen-facing translucent square behind IK joints, drawn under the ball.
    this.backplate = new THREE.SpriteMaterial({
      color: 0x6b6b6b,
      transparent: true,
      opacity: 0.45,
      depthTest: false,
      depthWrite: false,
    });
    const material = (color: number) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.72,
        metalness: 0.04,
        flatShading: true,
        transparent: true,
        opacity: 0.95,
        // depthTest off so a handle behind the mesh is still visible and still
        // clickable. A handle you cannot see is a handle you cannot trust.
        depthTest: false,
      });
    this.materials = {
      left: material(0x3f45c4),
      right: material(0xc04646),
      center: material(0x3fa046),
      hips: material(0xc8bd32),
      highlight: material(0xffc53d),
    };
    if (options.exclude?.length) {
      this.group.userData.exclude = [...options.exclude];
    }
  }

  /** The object to add to the scene. */
  get object(): THREE.Object3D {
    return this.group;
  }

  get showing(): boolean {
    return this.visible;
  }

  /** Number of live handles, for tests and status text. */
  get count(): number {
    return this.group.children.length;
  }

  /**
   * Point the handles at a skeleton, rebuilding them for its bone list.
   *
   * Pass null to clear. Rebuilding rather than toggling visibility is what
   * makes a model swap correct: the horse has no finger bones and the
   * mannequin has them, and a shared pool would show stale handles.
   */
  setSkeleton(skeleton: PosableSkeleton | null): void {
    this.skeleton = skeleton;
    this.clear();
    if (!skeleton) {
      this.group.visible = false;
      this.visible = false;
      return;
    }
    const exclude = new Set(
      (this.group.userData.exclude as string[] | undefined) ?? [],
    );
    for (const name of skeleton.getBoneNames()) {
      if (exclude.has(name)) continue;
      const mesh = new THREE.Mesh(
        this.geometry,
        this.highlighted ? this.materials.highlight : this.materialForBone(name),
      );
      mesh.name = `JointHandle:${name}`;
      mesh.userData.boneName = name;
      // Handles must never intercept an orbit drag. Picking happens in JS from
      // bone positions, so the mesh raycast is stubbed out entirely.
      mesh.raycast = () => undefined;
      mesh.renderOrder = 999;
      if (BACKPLATE_BONE.test(name)) {
        // Child of the handle so it follows and scales with it, and stays out
        // of count/pickBone, which only look at the group's direct children.
        const plate = new THREE.Sprite(this.backplate);
        plate.scale.setScalar(BACKPLATE_SCALE);
        plate.raycast = () => undefined;
        plate.renderOrder = 998;
        mesh.add(plate);
      }
      this.group.add(mesh);
    }
    this.sync();
  }

  /** Show or hide every handle. */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible && this.count > 0;
  }

  /** Highlight all handles while the user is choosing a joint for a prop. */
  setHighlighted(on: boolean): void {
    this.highlighted = on;
    for (const child of this.group.children) {
      const mesh = child as THREE.Mesh;
      const name = mesh.userData.boneName as string | undefined;
      if (name) {
        mesh.material = on
          ? this.materials.highlight
          : this.materialForBone(name);
      }
    }
  }

  /**
   * Re-place every handle on its bone.
   *
   * Called once per rendered frame, after posing has been applied, so the
   * handles track the pose rather than the rest position.
   */
  sync(): void {
    if (!this.skeleton) return;
    const worldPosition = new THREE.Vector3();
    this.group.updateMatrixWorld(true);
    const unit = this.torsoLength() * RADIUS_PER_SIZE;
    for (const child of this.group.children) {
      const mesh = child as THREE.Mesh;
      const name = mesh.userData.boneName as string | undefined;
      if (!name) continue;
      const bone = this.skeleton.getBone(name);
      if (!bone) continue;
      bone.getWorldPosition(worldPosition);
      mesh.position.copy(this.group.worldToLocal(worldPosition));
      const finger = FINGER_BONE.test(name) ? FINGER_SCALE : 1;
      mesh.scale.setScalar(unit * this.skeleton.gizmoSize(name) * finger);
    }
  }

  /** Summed Hips..Head segment lengths in world units; constant across poses. */
  private torsoLength(): number {
    if (!this.skeleton) return FALLBACK_TORSO;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    let total = 0;
    for (let i = 1; i < TORSO_CHAIN.length; i++) {
      const from = this.skeleton.getBone(TORSO_CHAIN[i - 1]);
      const to = this.skeleton.getBone(TORSO_CHAIN[i]);
      if (!from || !to) return FALLBACK_TORSO;
      total += from.getWorldPosition(a).distanceTo(to.getWorldPosition(b));
    }
    return total > 0 ? total : FALLBACK_TORSO;
  }

  /** Handle under the pointer, or null. See pickOnScreen. */
  pickBone(raycaster: THREE.Raycaster): string | null {
    if (!this.skeleton || !this.visible) return null;
    const targets: ScreenTarget[] = [];
    for (const child of this.group.children) {
      const name = child.userData.boneName as string | undefined;
      if (!name) continue;
      targets.push({ name, position: child.getWorldPosition(new THREE.Vector3()), radius: child.scale.x });
    }
    return pickOnScreen(raycaster, targets, PICK_SLACK);
  }

  private clear(): void {
    for (const child of [...this.group.children]) this.group.remove(child);
  }

  private materialForBone(name: string): THREE.MeshStandardMaterial {
    const side = name.toLowerCase();
    if (side.includes("hip")) return this.materials.hips;
    if (side.includes("left")) return this.materials.left;
    if (side.includes("right")) return this.materials.right;
    return this.materials.center;
  }

  dispose(): void {
    this.clear();
    this.geometry.dispose();
    this.backplate.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    this.skeleton = null;
  }
}
