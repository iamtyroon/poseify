// Scene library audit: which premade scenes are broken, and how.
//
// Loads every scene through the app's own converter, poses each figure with
// the app's PosableSkeleton on the real FBX rigs, and measures what can go
// wrong without a browser. Nobody can eyeball 5,500 scenes; this ranks them.
//
//   npm run scenes:audit            -> tools/out/scene-audit.json + summary
//
// Broken  : nothing would render, or a figure failed to load or pose.
// Suspect : a figure sinks into the floor, a hand-sized prop floats away from
//           every figure, a stand-in character or missing prop is used.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { convertVendorScene, type VendorSceneSummary } from "../src/scene/VendorSceneLoader";
import { findModel, normaliseToMetres } from "../src/models/ModelCatalog";
import { buildProp, findProp } from "../src/props/PropCatalog";
import { flattenLibraryProp } from "../src/props/PropSystem";
import { PosableSkeleton } from "../src/posing/PosableSkeleton";
import { clonePosable } from "../src/scene/SceneThumbnail";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const SCENES = join(PUBLIC, "reference", "library", "scenes");
const SCENE_INDEX = join(PUBLIC, "catalog", "scenes.json");
const OUT = join(ROOT, "tools", "out", "scene-audit.json");

// Thresholds, in metres.
const BELOW_FLOOR = 0.15; // lowest joint further under y = 0 than this
// Mermaid tails hang below the rock they sit on in the library's own scenes.
const MAY_HANG_BELOW = /mermaid/i;
const FLOAT_GAP = 0.6; // hand-sized prop this far from every figure
const HAND_SIZED = 1.5;
const IK_HELPER = /IKTarget|Pole/i; // props larger than this may legitimately stand apart

type Severity = "broken" | "suspect" | "ok";
interface Finding {
  id: string;
  name: string;
  file: string;
  severity: Severity;
  issues: string[];
}

const substituted = new Set(
  [...readFileSync(join(ROOT, "src", "scene", "SceneModelMap.ts"), "utf8").matchAll(
    /poseifyId: "[^"]+", vendorName: "([^"]+)" \}, \/\/ substituted/g,
  )].map((m) => m[1]),
);

function parseFbx(publicPath: string): THREE.Object3D {
  if (/\.obj$/i.test(publicPath)) return new OBJLoader().parse(readFileSync(join(PUBLIC, decodeURIComponent(publicPath)), "utf8"));
  const buf = readFileSync(join(PUBLIC, decodeURIComponent(publicPath)));
  return new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
}

const modelTemplates = new Map<string, THREE.Object3D | null>();
function modelTemplate(id: string): THREE.Object3D | null {
  if (!modelTemplates.has(id)) {
    const config = findModel(id);
    let root: THREE.Object3D | null = null;
    try {
      if (config?.path) {
        root = parseFbx(config.path);
        normaliseToMetres(root);
      }
    } catch {
      root = null;
    }
    modelTemplates.set(id, root);
  }
  return modelTemplates.get(id) ?? null;
}

const propBounds = new Map<string, THREE.Box3 | null>();
/** A prop's local bounds at scale 1, measured once per asset. */
function propLocalBounds(id: string): THREE.Box3 | null {
  if (!propBounds.has(id)) {
    const config = findProp(id);
    let box: THREE.Box3 | null = null;
    try {
      const root = config?.procedural ? buildProp(config.procedural) : config?.path ? flattenLibraryProp(parseFbx(config.path)) : null;
      if (root) {
        // The scene transform replaces the root's (flattened) transform, so
        // measure the geometry with the root at identity.
        root.position.set(0, 0, 0);
        root.quaternion.identity();
        root.scale.set(1, 1, 1);
        root.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(root);
      }
    } catch {
      box = null;
    }
    propBounds.set(id, box);
  }
  return propBounds.get(id) ?? null;
}

function figureBounds(root: THREE.Object3D): THREE.Box3 {
  // Joints, not skinned vertices: fast, and enough to see a figure's extent.
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((o) => {
    // The *_OP_IK rigs carry IK target/pole helper bones that rest below the
    // feet; they are not part of the body and would read as a sinking figure.
    if ((o as THREE.Bone).isBone && !IK_HELPER.test(o.name)) box.expandByPoint(o.getWorldPosition(new THREE.Vector3()));
  });
  return box;
}

function audit(summary: VendorSceneSummary): Finding {
  const issues: string[] = [];
  let broken = false;
  const raw = JSON.parse(readFileSync(join(SCENES, summary.file), "utf8"));
  const { scene, skipped } = convertVendorScene(raw, summary.name);

  for (const reason of skipped) issues.push(`skipped: ${reason}`);
  for (const obj of Object.values(raw.sceneObjects ?? {}) as { isModel?: boolean; isDeleted?: boolean; name?: string }[]) {
    if (obj?.isModel && !obj.isDeleted && obj.name && substituted.has(obj.name)) issues.push(`stand-in character: ${obj.name}`);
  }

  const figures: THREE.Box3[] = [];
  for (const spec of scene.models) {
    if (spec.state?.hidden) continue;
    const base = modelTemplate(spec.id);
    const config = findModel(spec.id);
    if (!base || !config) {
      issues.push(`figure failed to load: ${spec.id}`);
      broken = true;
      continue;
    }
    const root = clonePosable(base);
    root.position.fromArray(spec.transform.position);
    root.quaternion.fromArray(spec.transform.rotation);
    root.scale.fromArray(spec.transform.scale);
    try {
      const skeleton = new PosableSkeleton(root, config, { requireHands: false, bindHands: true });
      const pose = spec.poseSpace === "absolute" ? skeleton.fromAbsolute(spec.pose) : spec.pose;
      skeleton.applyPose(pose, spec.rootOffset, spec.rootPosition, spec.rootScale);
    } catch (err) {
      issues.push(`figure failed to pose: ${spec.id} (${err instanceof Error ? err.message : String(err)})`);
      broken = true;
      continue;
    }
    const box = figureBounds(root);
    figures.push(box);
    if (box.min.y < -BELOW_FLOOR && !MAY_HANG_BELOW.test(spec.id)) issues.push(`figure ${spec.id} sinks ${(-box.min.y).toFixed(2)} m below the floor`);
  }
  if (scene.models.length > 0 && figures.length === 0) broken = true;
  if (scene.models.length === 0 && scene.props.length === 0) {
    issues.push("empty scene");
    broken = true;
  }

  for (const spec of scene.props) {
    if (!spec.id || spec.state?.hidden) continue;
    const local = propLocalBounds(spec.id);
    if (!local || local.isEmpty()) continue;
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(spec.transform.position),
      new THREE.Quaternion().fromArray(spec.transform.rotation),
      new THREE.Vector3().fromArray(spec.transform.scale),
    );
    const box = local.clone().applyMatrix4(matrix);
    const size = box.getSize(new THREE.Vector3());
    if (Math.max(size.x, size.y, size.z) > HAND_SIZED || figures.length === 0) continue;
    const gap = Math.min(...figures.map((f) => f.distanceToPoint(box.getCenter(new THREE.Vector3()))));
    if (gap > FLOAT_GAP) issues.push(`prop ${spec.name ?? spec.id} floats ${gap.toFixed(2)} m from every figure`);
  }

  const severity: Severity = broken ? "broken" : issues.length ? "suspect" : "ok";
  return { id: summary.id, name: summary.name, file: summary.file, severity, issues };
}

const rawIndex = JSON.parse(readFileSync(SCENE_INDEX, "utf8"));
const index: VendorSceneSummary[] = Array.isArray(rawIndex)
  ? rawIndex
  : (Object.values(rawIndex).find(Array.isArray) as VendorSceneSummary[]);
const present = new Set(readdirSync(SCENES));
const findings: Finding[] = [];
for (const [i, summary] of index.entries()) {
  if (!present.has(summary.file)) {
    findings.push({ ...summary, severity: "broken", issues: ["scene file missing"] });
  } else {
    try {
      findings.push(audit(summary));
    } catch (err) {
      findings.push({ ...summary, severity: "broken", issues: [`unreadable: ${err instanceof Error ? err.message : String(err)}`] });
    }
  }
  if ((i + 1) % 500 === 0) console.log(`${i + 1}/${index.length}`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(findings.filter((f) => f.severity !== "ok"), null, 1));

const count = (s: Severity) => findings.filter((f) => f.severity === s).length;
const byKind = new Map<string, number>();
for (const f of findings) for (const issue of new Set(f.issues.map((i) => i.split(/[:(]| \d/)[0].replace(/ \S+ (sinks|floats)/, " $1")))) byKind.set(issue, (byKind.get(issue) ?? 0) + 1);
console.log(`\n${findings.length} scenes: ${count("ok")} ok, ${count("suspect")} suspect, ${count("broken")} broken`);
for (const [kind, n] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${kind}`);
console.log(`\nDetails: ${OUT}`);
