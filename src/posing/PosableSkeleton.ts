import * as THREE from "three";
import { CCDIKSolver } from "three/examples/jsm/animation/CCDIKSolver.js";
import {
  ALL_BONES,
  BODY_BONES,
  HAND_BONES,
  HIP_BONE,
  IK_CHAINS,
  RIG_PARENTS,
  type BodyBoneName,
} from "../rig/RigContract";
import { retargetSkeleton, type RetargetResult } from "../rig/Retargeter";
import { isControlBone } from "../rig/RigInference";
import { orderAnchors, resolveAnchorTarget, type Anchor } from "./Anchors";
import { gizmoSizeFor, type ModelLoadConfig } from "../models/ModelLoadConfig";
import type { ReferenceRig } from "../anim/Clip";

export type BoneRotation = [number, number, number, number];

export interface PosedBone {
  rotation: BoneRotation;
}

export type PoseData = Record<string, BoneRotation>;

/**
 * A rigged humanoid normalised onto the Poseify rig contract.
 *
 * Owns FK posing (rotate a joint, children follow), bone selection state, and
 * CCD IK for hand/foot chains. All public bone addressing uses contract names,
 * never source bone names, so posing code stays model-agnostic.
 */
export class PosableSkeleton {
  readonly root: THREE.Object3D;
  readonly config: ModelLoadConfig;
  readonly retarget: RetargetResult;

  // contractName -> bone. The only addressable surface for posing.
  readonly bones: Map<string, THREE.Bone> = new Map();

  // A humanoid's non-contract joints (tail, extra toes), by their own name.
  // Poses can address them; the UI cannot, so no extra handles appear.
  private readonly extraBones: Map<string, THREE.Bone> = new Map();

  // Local rotation authored per bone, as [x,y,z,w]. Source of truth.
  private readonly rotations: PoseData = {};

  private readonly restQuaternions = new Map<string, THREE.Quaternion>();
  // One solver per chain: CCDIKSolver.update() solves every chain it holds,
  // so a single shared solver would drag the opposite limb and both feet
  // along with the effector being dragged.
  private readonly ikSolvers = new Map<string, CCDIKSolver>();
  private ikEnabled = false;
  private selectedBone: string | null = null;
  // Target proxies live under the scene root so CCDIKSolver can read their
  // matrixWorld, exactly as the solver expects for `ik.target`.
  private readonly ikTargets = new Map<string, THREE.Bone>();
  // Bone -> index in the solver's skeleton.bones array. Keyed by object, not
  // name: some exports (the Mixamo X/Y Bot) carry two bones per name.
  private readonly solverBoneIndex = new Map<THREE.Bone, number>();

  constructor(
    root: THREE.Object3D,
    config: ModelLoadConfig,
    options: {
      requireHands?: boolean;
      /**
       * Bind the finger bones when the model has them, without requiring them.
       *
       * `requireHands` is all-or-nothing: a model missing any finger bone
       * resolves only the 22 core bones and the hand poses, hand-pose export
       * and per-limb finger mirroring all silently do nothing. Setting this
       * instead asks the retargeter to look for the full 62 while still
       * validating against the core contract, so a handless model (the horse,
       * the mermaids) loads and poses fine and simply has no fingers.
       */
      bindHands?: boolean;
      retarget?: RetargetResult;
      /**
       * Skip IK chain setup. CCDIKSolver needs a SkinnedMesh, so a bone-only
       * rig (pose thumbnails, FK-only previews) must opt out rather than
       * throw.
       */
      enableIK?: boolean;
    } = {},
  ) {
    this.root = root;
    this.config = config;

    const retarget =
      options.retarget ??
      retargetSkeleton(root, {
        requireHands: options.requireHands ?? false,
        bindFingers: options.bindHands ?? false,
      });
    this.retarget = retarget;

    for (const [contractName, match] of retarget.matches) {
      // On a rig that is not a full humanoid (a mermaid, a horse), hierarchy
      // guesses are noise: they put "legs" on a tail. Keep name matches only.
      if (!retarget.ok && match.strategy === "heuristic") continue;
      this.bones.set(contractName, match.bone);
      this.restQuaternions.set(contractName, match.bone.quaternion.clone());
    }
    // Every other real joint is still posable by its own name, so any rig
    // gets a handle per bone. Humanoids already expose their contract set.
    this.addRemainingBones(retarget.ok ? this.extraBones : this.bones);

    // IK chains are humanoid limbs; other rigs pose by FK only.
    if (options.enableIK !== false && retarget.ok) this.setupIK();

    this.restHips = this.getRootBone()?.position.clone() ?? null;
    this.restLowest = this.lowestBoneHeight();

    // Rest orientation of each bone in character space (relative to the
    // model root) and its nearest posable ancestor, for fromReference.
    const toCharacter = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const nameOf = new Map([...this.bones].map(([name, bone]) => [bone as THREE.Object3D, name]));
    for (const [name, bone] of this.bones) {
      this.restCharacter.set(name, toCharacter.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
      this.restCharacterAt.set(name, this.root.worldToLocal(bone.getWorldPosition(new THREE.Vector3())));
      let up = bone.parent;
      while (up && up !== this.root && !nameOf.has(up)) up = up.parent;
      this.characterParent.set(name, up ? nameOf.get(up) ?? null : null);
    }
  }

  private readonly restCharacter = new Map<string, THREE.Quaternion>();
  private readonly restCharacterAt = new Map<string, THREE.Vector3>();
  private readonly characterParent = new Map<string, string | null>();
  private readonly alignments = new WeakMap<ReferenceRig, Map<string, THREE.Quaternion>>();

  /**
   * Per arm bone, the swing that points this rig's rest bone where the
   * reference rig's rest bone points. Models load in their skin bind pose,
   * and arms are where bind poses differ by convention (A-pose vs T-pose):
   * unaligned, an A-pose model keeps its arms low through every clip. Legs and
   * spine are left alone, because there a different rest shape is anatomy (a
   * werewolf's bent legs) that the clip should keep.
   */
  private alignTo(reference: ReferenceRig): Map<string, THREE.Quaternion> {
    const cached = this.alignments.get(reference);
    if (cached) return cached;
    const align = new Map<string, THREE.Quaternion>();
    for (const name of this.bones.keys()) {
      if (!/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(name)) continue;
      const child = segmentChild(name);
      const a = this.restCharacterAt.get(name);
      const b = child && this.restCharacterAt.get(child);
      const ra = reference[name]?.at;
      const rb = child && reference[child]?.at;
      if (!a || !b || !ra || !rb) continue;
      const mine = b.clone().sub(a);
      const theirs = new THREE.Vector3(...rb).sub(new THREE.Vector3(...ra));
      if (mine.lengthSq() < 1e-12 || theirs.lengthSq() < 1e-12) continue;
      align.set(name, new THREE.Quaternion().setFromUnitVectors(mine.normalize(), theirs.normalize()));
    }
    this.alignments.set(reference, align);
    return align;
  }

  /**
   * Re-express rotations authored relative to another rig's rest pose so each
   * bone makes the same character-space motion on this rig.
   *
   * Clip rotations are local to the reference rig's bones. Models that share
   * the bone names can still orient those bones' local axes differently (the
   * Mixamo bots differ by up to 176 degrees), so applying the numbers as-is
   * turns limbs the wrong way. Here each reference bone's character-space
   * change is rebuilt parent-first (delta = delta(parent) * C * rel * C^-1,
   * with C its rest orientation), then mapped onto this rig's rest M after
   * swinging it to the reference's rest direction A (alignTo):
   * rel' = M^-1 * (delta(parent') * A(parent'))^-1 * delta * A * M.
   */
  fromReference(pose: PoseData, reference: ReferenceRig): PoseData {
    const delta = new Map<string, THREE.Quaternion>();
    for (const [name, { parent, rest }] of Object.entries(reference)) {
      const c = new THREE.Quaternion(...rest);
      const r = pose[name];
      const own = r
        ? c.clone().multiply(new THREE.Quaternion(...r).normalize()).multiply(c.clone().invert())
        : new THREE.Quaternion();
      const base = (parent && delta.get(parent)) || new THREE.Quaternion();
      delta.set(name, base.clone().multiply(own));
    }
    const align = this.alignTo(reference);
    const identity = new THREE.Quaternion();
    const out: PoseData = {};
    // Every bone the reference knows is set, not only the ones the frame
    // names: a bone at rest still needs its swing to the reference's rest.
    for (const name of new Set([...Object.keys(pose), ...Object.keys(reference)])) {
      const d = delta.get(name);
      const m = this.restCharacter.get(name);
      if (!d || !m) {
        // Bones the reference does not describe keep their authored rotation.
        if (pose[name]) out[name] = pose[name];
        continue;
      }
      const parent = this.characterParent.get(name);
      const dp = (parent && delta.get(parent)) || identity;
      const ap = (parent && align.get(parent)) || identity;
      const q = m
        .clone()
        .invert()
        .multiply(dp.clone().multiply(ap).invert())
        .multiply(d)
        .multiply(align.get(name) ?? identity)
        .multiply(m);
      out[name] = [q.x, q.y, q.z, q.w];
    }
    return out;
  }

  // Bind hip position and lowest-joint height, for grounding clip frames.
  private readonly restHips: THREE.Vector3 | null;
  private readonly restLowest: number;
  private grounded = false;

  /** Height of the lowest contract joint, in the model root's space. */
  private lowestBoneHeight(): number {
    this.root.updateMatrixWorld(true);
    const toRoot = this.root.matrixWorld.clone().invert();
    const p = new THREE.Vector3();
    let lowest = Infinity;
    for (const bone of this.bones.values()) {
      lowest = Math.min(lowest, p.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(toRoot).y);
    }
    return lowest;
  }

  /**
   * Move the hips vertically so the lowest joint sits where it does at rest.
   *
   * Clip frames carry rotations only, so a crouch or kneel would otherwise
   * keep standing hip height and float. Works from the bind hip position, so
   * it is idempotent and independent of units and model scale.
   */
  groundToRest(): void {
    const hips = this.getRootBone();
    if (!hips?.parent || !this.restHips || !Number.isFinite(this.restLowest)) return;
    hips.position.copy(this.restHips);
    const lift = this.restLowest - this.lowestBoneHeight();
    const from = this.root.localToWorld(new THREE.Vector3());
    const to = this.root.localToWorld(new THREE.Vector3(0, lift, 0));
    hips.position.add(hips.parent.worldToLocal(to).sub(hips.parent.worldToLocal(from)));
    hips.updateMatrixWorld(true);
    this.grounded = true;
  }

  private addRemainingBones(into: Map<string, THREE.Bone>): void {
    const mapped = new Set(this.bones.values());
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Bone) || mapped.has(o) || isControlBone(o.name)) return;
      let name = o.name || "Bone";
      for (let n = 2; this.bones.has(name) || into.has(name); n += 1) name = `${o.name || "Bone"} ${n}`;
      into.set(name, o);
      this.restQuaternions.set(name, o.quaternion.clone());
    });
  }

  /** Hips, or on a rig without them (the horse's Pelvis) its top bone. */
  getRootBone(): THREE.Bone | undefined {
    const hips = this.bones.get(HIP_BONE);
    if (hips) return hips;
    let top: THREE.Bone | undefined;
    this.root.traverse((o) => {
      if (!top && o instanceof THREE.Bone && !(o.parent instanceof THREE.Bone) && !isControlBone(o.name)) top = o;
    });
    return top;
  }

  /** Any bone a pose may address: contract joints, then the rig's extras. */
  private poseBone(name: string): THREE.Bone | undefined {
    return this.bones.get(name) ?? this.extraBones.get(name);
  }

  /** True when the required contract bones resolved (a full humanoid). */
  get isValid(): boolean {
    return this.retarget.ok;
  }

  /** True when there is at least one joint to pose, humanoid or not. */
  get isPosable(): boolean {
    return this.bones.size > 0;
  }

  getBone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  /** All contract names this skeleton can pose. */
  getBoneNames(): readonly string[] {
    return [...this.bones.keys()];
  }

  get selected(): string | null {
    return this.selectedBone;
  }

  selectBone(name: string | null): void {
    this.selectedBone = name && this.bones.has(name) ? name : null;
  }

  // ------------------------------------------------------------------ FK

  /**
   * Rotate a bone by an incremental rotation in its local space.
   * This is the gizmo path: each drag produces a delta, not an absolute.
   */
  rotateBone(name: string, delta: THREE.Euler): boolean {
    const bone = this.bones.get(name);
    if (!bone) return false;
    const current = this.rotations[name];
    const base = current
      ? new THREE.Quaternion(current[0], current[1], current[2], current[3])
      : new THREE.Quaternion();
    base.multiply(new THREE.Quaternion().setFromEuler(delta));
    this.setBoneRotation(name, base);
    return true;
  }

  /** Set an absolute local rotation (euler radians) for a bone. */
  setBoneRotationEuler(name: string, euler: THREE.Euler): void {
    const bone = this.bones.get(name);
    if (!bone) return;
    this.setBoneRotation(name, new THREE.Quaternion().setFromEuler(euler));
  }

  /** Set an absolute local quaternion for a bone. Primary pose-transfer path. */
  setBoneRotation(name: string, q: THREE.Quaternion): void {
    const bone = this.poseBone(name);
    if (!bone) return;
    this.rotations[name] = [q.x, q.y, q.z, q.w];
    // Apply the authored rotation ON TOP OF the model's bind orientation rather
    // than replacing it. Every model sharing the rig contract can have a
    // different rest orientation (a T-pose FBX, a differently-posed rig), and
    // overwriting the bind quaternion would make the same pose land differently
    // on each one, which is exactly what pose transfer must not do.
    const bind = this.restQuaternions.get(name) ?? new THREE.Quaternion();
    bone.quaternion.copy(bind).multiply(q);
    this.applyDown(name);
  }

  /**
   * Convert ABSOLUTE local rotations into this rig's bind-relative form.
   *
   * The reference library stores each bone's full local rotation (an untouched
   * bone holds its rest value, not identity), while setBoneRotation composes on
   * top of the bind. Feeding absolute data straight in doubles every rest
   * twist; this undoes the bind first: relative = bind^-1 * absolute.
   */
  fromAbsolute(pose: PoseData): PoseData {
    const out: PoseData = {};
    for (const [name, r] of Object.entries(pose)) {
      const q = new THREE.Quaternion(r[0], r[1], r[2], r[3]);
      const bind = this.restQuaternions.get(name);
      const relative = bind ? bind.clone().invert().multiply(q) : q;
      out[name] = [relative.x, relative.y, relative.z, relative.w];
    }
    return out;
  }

  /** Propagate a bone's transform to all descendants, parent-first. */
  private applyDown(name: string): void {
    const bone = this.poseBone(name);
    if (!bone) return;
    // updateMatrixWorld(true) recurses the whole subtree with force=true, which
    // is what is needed here: a finger's world matrix is composed through
    // wrist, forearm, arm and spine, so updating only the direct child leaves
    // every deeper descendant stale. A full-body pose then skinning-deforms
    // against those stale frames and the mesh comes apart.
    bone.updateMatrixWorld(true);
  }

  getBoneQuaternion(name: string): THREE.Quaternion | null {
    // The authored rotation, not the composed world-local one: callers compare
    // these across models, and the bind orientation is per-model.
    const authored = this.rotations[name];
    return authored ? new THREE.Quaternion(...authored) : null;
  }

  getBoneEuler(name: string): THREE.Euler | null {
    const bone = this.bones.get(name);
    return bone
      ? new THREE.Euler().setFromQuaternion(bone.quaternion, "XYZ")
      : null;
  }

  /** Snapshot every authored rotation. Basis for save/pose-copy. */
  getPose(): PoseData {
    const out: PoseData = {};
    for (const [name, r] of Object.entries(this.rotations)) {
      out[name] = [r[0], r[1], r[2], r[3]];
    }
    return out;
  }

  /** Reset one bone to its bind rotation. */
  resetBone(name: string): void {
    const bone = this.poseBone(name);
    if (!bone) return;
    bone.quaternion.copy(this.restQuaternions.get(name) ?? new THREE.Quaternion());
    delete this.rotations[name];
    this.applyDown(name);
  }

  resetPose(): void {
    for (const name of Object.keys(this.rotations)) {
      this.resetBone(name);
    }
  }

  /**
   * Apply a full pose record. Bones absent from the pose reset to bind, so
   * switching poses never leaves stale rotations behind.
   * This is the pose-transfer entry point.
   */
  applyPose(
    pose: PoseData,
    rootOffset?: [number, number, number],
    rootPosition?: [number, number, number],
    rootScale?: [number, number, number],
  ): void {
    const hips = this.getRootBone();
    // A grounded clip frame moved the hips; the next pose starts from bind.
    if (this.grounded && hips && this.restHips) hips.position.copy(this.restHips);
    this.grounded = false;
    const bindRoot = this.rootOffset.copy(hips?.position ?? new THREE.Vector3());
    this.resetPose();
    for (const [name, r] of Object.entries(pose)) {
      if (!this.poseBone(name)) continue;
      this.setBoneRotation(name, new THREE.Quaternion(r[0], r[1], r[2], r[3]));
    }

    // The rig has no pelvis bone and Hips is the skeleton root, so rotating it
    // spins the figure without lowering it. Seated and kneeling poses pass an
    // explicit root offset, which is applied as a translation on the root bone
    // and folded back into the bind offset so repeated poses do not accumulate.
    if (hips) {
      const offset = rootOffset
        ? new THREE.Vector3(...rootOffset)
        : new THREE.Vector3(0, 0, 0);
      // A saved scene records where the hips actually were; restore that
      // exactly rather than offsetting from wherever they are now.
      if (rootPosition) hips.position.fromArray(rootPosition);
      else hips.position.copy(bindRoot).add(offset);
      if (rootScale) hips.scale.fromArray(rootScale);
      hips.updateMatrixWorld(true);
    }
  }

  /**
   * Apply a hand pose to the finger bones only, leaving the body untouched.
   *
   * The separate entry point is the point of the whole subsystem: "paste hand
   * only" must not disturb a body pose the artist has already built. Returns the
   * bones it could not apply so the caller can say why a model without fingers
   * did nothing, rather than failing silently.
   */
  applyHandPose(hand: PoseData): string[] {
    const missing: string[] = [];
    for (const [name, r] of Object.entries(hand)) {
      if (!this.bones.has(name)) {
        missing.push(name);
        continue;
      }
      this.setBoneRotation(name, new THREE.Quaternion(r[0], r[1], r[2], r[3]));
    }
    return missing;
  }

  /**
   * Snapshot just the finger bones, for Copy Pose (And Hand Pose).
   *
   * Returning the hands separately from getPose() is what keeps the two
   * channels independent: pasting the body back cannot disturb the hands, and
   * vice versa.
   */
  getHandPose(): PoseData {
    const handSet = new Set(HAND_BONES);
    const out: PoseData = {};
    for (const [name, r] of Object.entries(this.rotations)) {
      if (handSet.has(name)) out[name] = [r[0], r[1], r[2], r[3]];
    }
    return out;
  }

  /** Reset every finger bone to bind, leaving the body pose alone. */
  resetHandPose(): void {
    for (const name of Object.keys(this.rotations)) {
      if (HAND_BONES.includes(name)) this.resetBone(name);
    }
  }
  /**
   * Per-frame anchor constraint pass.
   *
   * Runs *after* IK and *before* the caller applies the skeleton, so an anchored
   * hand wins over an IK solution that is being dragged, and the resulting bone
   * transform is what reaches the mesh. Anchors are applied in dependency order
   * (see orderAnchors) so a chain resolves in one sweep rather than needing one
   * pass per link.
   *
   * Anchors whose bone or target is absent from the scene are skipped and
   * counted, so a deleted prop drops the anchor instead of snapping the bone to
   * the world origin.
   */
  applyAnchors(
    anchors: readonly Anchor[],
    props: ReadonlyMap<string, THREE.Object3D>,
  ): { applied: number; skipped: number } {
    if (anchors.length === 0) return { applied: 0, skipped: 0 };
    this.root.updateMatrixWorld(true);

    const targetPos = new THREE.Vector3();
    const parentWorld = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    let applied = 0;
    let skipped = 0;

    for (const anchor of orderAnchors(anchors)) {
      const bone = this.bones.get(anchor.bone);
      if (!bone) {
        skipped += 1;
        continue;
      }
      const world = resolveAnchorTarget(anchor, this.bones, props, targetPos);
      if (!world) {
        skipped += 1;
        continue;
      }

      // Convert the target's world point into the bone's parent space, then
      // write it back as a local position. Rotating the bone is left alone:
      // an anchor pins *where* a joint is, not which way it faces, and forcing
      // an orientation would fight the body pose.
      if (bone.parent) {
        bone.parent.updateWorldMatrix(true, false);
        parentWorld.copy(bone.parent.matrixWorld).invert();
        local.makeTranslation(world.x, world.y, world.z);
        local.premultiply(parentWorld);
        local.decompose(position, quaternion, scale);
        bone.position.copy(position);
      } else {
        bone.position.copy(world);
      }
      bone.updateMatrixWorld(true);
      applied += 1;
    }

    // Children inherit the corrected transform, so the whole chain below the
    // anchor follows without each bone needing its own anchor.
    for (const anchor of orderAnchors(anchors)) {
      const bone = this.bones.get(anchor.bone);
      if (bone) this.applyDown(anchor.bone);
    }
    return { applied, skipped };
  }
  private readonly rootOffset = new THREE.Vector3();

  // ------------------------------------------------------------------ IK

  private setupIK(): void {
    // The solver addresses bones by index into SkinnedMesh.skeleton.bones, so
    // it can only operate on a skinned mesh. Non-skinned rigs (procedural
    // skeletons in tests, external FBX without skin) get FK only.
    const chains = this.resolveIKChains();
    const mesh = findSkinnedMesh(this.root, chains.flat());
    if (!mesh || chains.length === 0) {
      this.ikEnabled = false;
      throw new Error(
        "PosableSkeleton: IK requires a SkinnedMesh with the full IK chains.",
      );
    }

    const skeletonBones = mesh.skeleton.bones;
    skeletonBones.forEach((b, i) => this.solverBoneIndex.set(b, i));

    for (const chain of chains) {
      const effector = chain[chain.length - 1];
      // Keyed by contract name: solveIK is called with "LeftHand", while the
      // bone itself is named whatever the rig calls it ("mixamorigLeftHand").
      const effectorName = [...this.bones].find(([, b]) => b === effector)![0];
      // The solver reads its goal from bones[ik.target], so the goal must be a
      // real bone in skeleton.bones.
      const target = new THREE.Bone();
      target.name = `${effector.name}_IKTarget`;
      this.root.add(target);
      const targetIndex = skeletonBones.length;
      skeletonBones.push(target);
      this.solverBoneIndex.set(target, targetIndex);
      this.ikTargets.set(effectorName, target);

      // links are the rotating joints, walked from the one nearest the
      // effector outwards. The effector itself is not a link, and the solver
      // asserts each link's parent-child continuity, so drop the effector and
      // reverse the parent->child chain.
      const links = [];
      for (let i = chain.length - 2; i >= 0; i--) {
        const index = this.solverBoneIndex.get(chain[i]);
        if (index === undefined) continue;
        links.push({ index });
      }

      this.ikSolvers.set(
        effectorName,
        new CCDIKSolver(mesh, [{
            target: targetIndex,
            effector: this.solverBoneIndex.get(effector)!,
            links,
            iteration: 24,
            minAngle: 0,
            maxAngle: Math.PI,
          }]),
      );
    }

    // Appending bones leaves boneMatrices too short (it is sized at
    // construction), which throws inside Skeleton.update() and silently drops
    // the whole figure from the render. Reallocate it.
    //
    // Only the appended IK targets get new inverses. The authored ones come
    // from the file and match the mesh's bind; recomputing them from the
    // current bone transforms (calculateInverses) is only correct if the mesh
    // was re-bound at the same scale, and models are no longer re-bound after
    // unit normalisation, so it skewed every skin by the cm->m factor.
    mesh.skeleton.boneMatrices = new Float32Array(skeletonBones.length * 16);
    const authored = Math.min(mesh.skeleton.boneInverses.length, skeletonBones.length);
    mesh.skeleton.boneInverses.length = skeletonBones.length;
    for (let i = authored; i < skeletonBones.length; i++) {
      skeletonBones[i].updateWorldMatrix(true, false);
      mesh.skeleton.boneInverses[i] = skeletonBones[i].matrixWorld.clone().invert();
    }

    this.ikEnabled = true;
  }

  private resolveIKChains(): THREE.Bone[][] {
    const chains: THREE.Bone[][] = [];
    // IK_CHAINS is effector-first; CCD wants parent -> child.
    for (const names of Object.values(IK_CHAINS)) {
      const ordered = [...names].reverse();
      const bones = ordered
        .map((n) => this.bones.get(n))
        .filter((b): b is THREE.Bone => b !== undefined);
      if (bones.length === ordered.length) chains.push(bones);
    }
    return chains;
  }

  setIKEnabled(enabled: boolean): void {
    this.ikEnabled = enabled;
  }

  get ikIsEnabled(): boolean {
    return this.ikEnabled;
  }

  /**
   * Solve the IK chain so `endEffector` reaches worldTarget, then commit the
   * solved rotations into the authored pose so FK editing, pose export, and
   * pose transfer all observe the same state.
   */
  solveIK(endEffector: string, worldTarget: THREE.Vector3): boolean {
    const effector = this.bones.get(endEffector);
    const target = this.ikTargets.get(endEffector);
    const solver = this.ikSolvers.get(endEffector);
    if (!effector || !target || !solver || !this.ikEnabled) return false;

    this.root.updateMatrixWorld(true);
    target.position.copy(target.parent!.worldToLocal(worldTarget.clone()));
    target.updateMatrixWorld(true);

    solver.update();

    // Commit the solved local rotations into the authored pose.
    for (const [name, bone] of this.bones) {
      this.rotations[name] = [
        bone.quaternion.x,
        bone.quaternion.y,
        bone.quaternion.z,
        bone.quaternion.w,
      ];
    }
    this.root.updateMatrixWorld(true);
    return true;
  }

  /** World position of a bone under the current pose. */
  getWorldPosition(
    name: string,
    out = new THREE.Vector3(),
  ): THREE.Vector3 | null {
    const bone = this.bones.get(name);
    if (!bone) return null;
    this.root.updateMatrixWorld(true);
    return bone.getWorldPosition(out);
  }

  /** Gizmo radius for a bone, honouring per-model tuning. */
  gizmoSize(name: string): number {
    return gizmoSizeFor(this.config, name);
  }

  get presentBodyBones(): BodyBoneName[] {
    return BODY_BONES.filter((n) => this.bones.has(n)) as BodyBoneName[];
  }

  get presentHandBones(): string[] {
    return HAND_BONES.filter((n) => this.bones.has(n));
  }

  /** Exposed for the OpenPose exporter and debug overlays. */
  get allContractBones(): readonly string[] {
    return ALL_BONES;
  }

  /** Contract parents, re-exported so callers need a single import. */
  static get parents(): Readonly<Record<string, string | null>> {
    return RIG_PARENTS;
  }
}

// CCDIKSolver operates on a SkinnedMesh. Find the first one under a root.
/** The skinned mesh driven by `bones`, else the first one. */
function findSkinnedMesh(
  root: THREE.Object3D,
  bones: readonly THREE.Bone[] = [],
): THREE.SkinnedMesh | null {
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
  });
  return (
    meshes.find((m) => bones.every((b) => m.skeleton.bones.includes(b))) ??
    meshes[0] ??
    null
  );
}

/**
 * The contract bone a bone's segment points at: the next joint down its own
 * chain. Null for chain ends and for Hips, whose children fork.
 */
function segmentChild(name: string): string | null {
  const next: Record<string, string> = { Spine: "Spine1", Spine1: "Spine2", Spine2: "Neck", Neck: "Head" };
  const side = /^(Left|Right)(.+)$/.exec(name);
  if (!side) return next[name] ?? null;
  const [, s, part] = side;
  const limb: Record<string, string> = {
    Shoulder: "Arm", Arm: "ForeArm", ForeArm: "Hand", Hand: "HandMiddle1",
    UpLeg: "Leg", Leg: "Foot", Foot: "ToeBase",
  };
  if (limb[part]) return s + limb[part];
  const finger = /^(Hand(?:Thumb|Index|Middle|Ring|Pinky))([1-3])$/.exec(part);
  return finger ? `${s}${finger[1]}${Number(finger[2]) + 1}` : null;
}
