<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { vendorBonesToPoseData, type VendorPoseSummary } from "../pose/VendorPoseLibrary";
import { handPoseThumbnail } from "../pose/HandPoseThumbnail";
import type { HandPose } from "../pose/HandPose";
import type { Pose } from "../pose/Pose";
import { loadVendorScene, searchVendorScenes } from "../scene/VendorSceneLoader";
import { sceneThumbnail } from "../scene/SceneThumbnail";
import type { SceneState } from "../scene/Scene";
import { HAND_BONES } from "../rig/RigContract";
import { objectThumbnail } from "../models/ModelThumbnail";
import { DEFAULT_LOAD_CONFIG } from "../models/ModelLoadConfig";
import type { CatalogEntry } from "../models/ModelCatalog";
import { asset, site } from "../config/assets";
import { thumbUrl } from "../config/thumbs";
import { buildProp } from "../props/PropCatalog";
import { clipThumbnail } from "../anim/ClipThumbnail";
import { loadClip } from "../anim/ClipPlayer";
import { MOTION_FILTERS, POSE_FILTERS, PROP_FAMILIES, SCENE_FILTERS, matchesWords } from "./libraryFilters";
import TileGrid from "./TileGrid.vue";
import UiIcon from "./UiIcon.vue";
import type { IconName } from "./icons";
import type { Tile } from "./tile";
import { vTip } from "./tooltip";
import { useWorkspace, type LibraryTab } from "./workspace";

const { posing, workspace } = useWorkspace();
const {
  catalog, thumbnails, loadThumbnails, loadingId, isFavorite, toggleFavorite, showFavoritesOnly, setPref,
  poseSearch, visiblePoses, visibleVendorPoses, vendorPoseIndex, vendorPoseError, loadVendorPoseLibrary,
  applyVendorPose, vendorThumb, applyPose, poseThumbs, loadPoseThumbnails, poseError, appliedPoseId,
  handSide, setHandSide, handPoseError, handPoseStatus, handPoseSearch, visibleHandPoses, applyHandPose,
  copyHandPose, pasteHandOnly, resetHands,
  clipSearch, clipSummaries, visibleClips, clipError, activeClipId, selectClip, togglePlayback,
  propCatalog, props, propError, vendorPropSearch, vendorPropFamily, visibleVendorProps, vendorPropThumb,
  addProp, addPropFromFile, addVendorProp, dropPropToFloor, placePropAtBone, toggleAttachToJoint, removeProp,
  selectObject, selectedObjectId, imagePlanes, removeImagePlane, activeModelId,
  allPremadeScenes, loadPremadeScene, vendorSceneIndex, loadVendorSceneLibrary, vendorSceneError, applyVendorScene,
  savedScenes, openSavedScene, deleteSavedScene, importSceneFile, sceneError,
} = posing;
const { library, swapping, selected, recentModelIds, addFigure, ensureFigure, showToast } = workspace;

const TABS: { id: LibraryTab; icon: IconName; label: string }[] = [
  { id: "figures", icon: "figure", label: "Figures" },
  { id: "poses", icon: "pose", label: "Poses" },
  { id: "hands", icon: "hand", label: "Hands" },
  { id: "animations", icon: "play", label: "Motion" },
  { id: "props", icon: "prop", label: "Props" },
  { id: "scenes", icon: "scene", label: "Scenes" },
];
const tab = computed<LibraryTab>(() => library.value ?? "figures");

// ------------------------------------------------------- search and filters
const figureSearch = ref("");
const sceneSearch = ref("");
const SEARCH = {
  figures: { model: figureSearch, hint: "Search figures" },
  poses: { model: poseSearch, hint: "Search poses: sword, wave, kneel" },
  hands: { model: handPoseSearch, hint: "Search hands: fist, point, open" },
  animations: { model: clipSearch, hint: "Search motions" },
  props: { model: vendorPropSearch, hint: "Search props: chair, sword, hat" },
  scenes: { model: sceneSearch, hint: "Search scenes" },
};
const query = computed({
  get: () => SEARCH[tab.value].model.value,
  set: (value: string) => { SEARCH[tab.value].model.value = value; },
});
const needle = computed(() => query.value.trim().toLowerCase());

const FAMILY_LABELS: Record<string, string> = {
  human: "Human", stylized: "Stylised", bot: "Robots", skeleton: "Skeletons", creature: "Creatures", animal: "Animals",
};
const FAVOURITES = "Favourites";
const MINE = "Mine";
const chips = computed<string[]>(() => {
  switch (tab.value) {
    case "figures": return [FAVOURITES, ...new Set(catalog.map((m) => FAMILY_LABELS[m.family] ?? m.family))];
    case "poses": return Object.keys(POSE_FILTERS);
    case "animations": return Object.keys(MOTION_FILTERS);
    case "props": return PROP_FAMILIES;
    case "scenes": return [MINE, ...Object.keys(SCENE_FILTERS)];
    default: return [];
  }
});
const picked = ref<Partial<Record<LibraryTab, string>>>({});
// The F shortcut also flips favourites, so that chip lives in the preferences.
const chip = computed(() => (tab.value === "figures" && showFavoritesOnly.value ? FAVOURITES : picked.value[tab.value] ?? null));
function setChip(name: string | null): void {
  const next = chip.value === name ? null : name;
  if (tab.value === "figures") {
    showFavoritesOnly.value = next === FAVOURITES;
    setPref("showFavoritesOnly", showFavoritesOnly.value);
  }
  if (tab.value === "props") vendorPropFamily.value = next;
  picked.value = { ...picked.value, [tab.value]: next === FAVOURITES || !next ? undefined : next };
}

// ------------------------------------------------------------------ figures
type FigureTile = Tile & { config: CatalogEntry };
const figureTiles = computed<FigureTile[]>(() => {
  const rank = new Map(recentModelIds.value.map((id, index) => [id, index]));
  return catalog
    .filter((m) => {
      if (chip.value === FAVOURITES) { if (!isFavorite(m.id)) return false; }
      else if (chip.value && (FAMILY_LABELS[m.family] ?? m.family) !== chip.value) return false;
      return !needle.value || `${m.name} ${m.family} ${m.tags.join(" ")}`.toLowerCase().includes(needle.value);
    })
    // Recently used figures first; the sort is stable for the rest.
    .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || 0)
    .map((m) => ({
      id: m.id, name: m.name, config: m, thumb: thumbnails.value[m.id],
      pending: !thumbnails.value[m.id], busy: loadingId.value === m.id,
    }));
});

// -------------------------------------------------------------------- poses
type PoseTile = Tile & { vendor?: VendorPoseSummary; local?: Pose };
const poseTiles = computed<PoseTile[]>(() => {
  const words = chip.value ? POSE_FILTERS[chip.value] : undefined;
  const local = visiblePoses.value
    .filter((pose) => !words || matchesWords(`${pose.name} ${pose.tags.join(" ")}`, words))
    .map((pose) => ({ id: pose.id, name: pose.name, local: pose, thumb: poseThumbs.value[pose.id], pending: !poseThumbs.value[pose.id] }));
  const vendor = visibleVendorPoses.value
    .filter((pose) => !words || matchesWords(`${pose.name} ${pose.category}`, words))
    .map((pose) => ({ id: pose.id, name: pose.name, vendor: pose, thumb: vendorThumb(pose) }));
  return [...local, ...vendor];
});
async function usePose(tile: PoseTile): Promise<void> {
  if (!(await ensureFigure())) return;
  if (tile.vendor) await applyVendorPose(tile.vendor);
  else if (tile.local) applyPose(tile.local);
}
function drawPoses(tiles: readonly PoseTile[]): void {
  const local = tiles.flatMap((tile) => (tile.local && !tile.thumb ? [tile.local] : []));
  if (local.length) void loadPoseThumbnails(local);
}

// -------------------------------------------------------------------- hands
interface BundledHand { id: string; name: string; file: string; sides: ("Left" | "Right")[]; thumb: string | null }
type HandTile = Tile & { bundled?: BundledHand; local?: HandPose };
const bundledHands = ref<BundledHand[]>([]);
const handError = ref("");
const bothHands = ref(false);
const handThumbs = ref<Record<string, string>>({});
const handTiles = computed<HandTile[]>(() => [
  ...bundledHands.value
    .filter((hand) => (bothHands.value || hand.sides.includes(handSide.value)) && hand.name.toLowerCase().includes(needle.value))
    .map((hand) => ({ id: hand.id, name: hand.name, bundled: hand, thumb: hand.thumb && thumbUrl("hand-poses", hand.thumb) })),
  ...visibleHandPoses.value.map((pose) => ({ id: pose.id, name: pose.name, local: pose, thumb: handThumbs.value[pose.id], pending: !handThumbs.value[pose.id] })),
]);
async function loadBundledHands(): Promise<void> {
  try {
    const res = await fetch(site("catalog/hand-poses.json"));
    if (!res.ok) throw new Error(String(res.status));
    bundledHands.value = (await res.json()).hands;
    handError.value = "";
  } catch {
    handError.value = "Could not load the hand pose library.";
  }
}
async function useHand(tile: HandTile): Promise<void> {
  if (!(await ensureFigure())) return;
  if (tile.local) { applyHandPose(tile.local); return; }
  const hand = tile.bundled;
  if (!hand) return;
  const sides = bothHands.value ? hand.sides : [handSide.value];
  try {
    const res = await fetch(`${asset("reference/library")}/hand_poses/${encodeURIComponent(hand.file)}`);
    if (!res.ok) throw new Error(`Could not load ${hand.name}.`);
    const pose = vendorBonesToPoseData(await res.json());
    for (const side of sides) {
      const bones = Object.fromEntries(Object.entries(pose).filter(([bone]) => HAND_BONES.includes(bone) && bone.startsWith(side)));
      if (!Object.keys(bones).length) throw new Error(`${hand.name} has no ${side.toLowerCase()} hand.`);
      applyHandPose({ id: `source:${hand.id}`, name: hand.name, side, tags: [], bones }, true);
    }
    handError.value = "";
  } catch (err) {
    handError.value = err instanceof Error ? err.message : String(err);
  }
}
async function drawHands(tiles: readonly HandTile[]): Promise<void> {
  const model = previewModel();
  for (const { local } of tiles) {
    if (!local || !model || handThumbs.value[local.id]) continue;
    const image = await handPoseThumbnail(model, local);
    if (image) handThumbs.value = { ...handThumbs.value, [local.id]: image };
  }
}
function handClipboard(run: () => void): void {
  handPoseError.value = null;
  run();
  if (!handPoseError.value && handPoseStatus.value) showToast(handPoseStatus.value);
}
const previewModel = (): CatalogEntry | undefined => catalog.find((m) => m.id === "mannequin_male") ?? catalog[0];

// ------------------------------------------------------------------ motions
type ClipTile = Tile & { gif?: string };
const drawnClips = ref<Record<string, string>>({});
const hoveredClip = ref<string | null>(null);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clipTiles = computed<ClipTile[]>(() => {
  const words = chip.value ? MOTION_FILTERS[chip.value] : undefined;
  return visibleClips.value
    .filter((clip) => !words || matchesWords(clip.name, words))
    .map((clip) => {
      const thumb = (clip as { thumb?: string }).thumb;
      // The animated GIF streams only while its tile is hovered or focused.
      const live = thumb && !reduceMotion && hoveredClip.value === clip.id;
      return {
        id: clip.id, name: clip.name, badge: `${clip.durationSeconds.toFixed(1)} s`,
        thumb: live ? asset(`vendor/mocap/${thumb}`) : thumb ? thumbUrl("animations", thumb) : drawnClips.value[clip.id],
        pending: !thumb && !drawnClips.value[clip.id],
      };
    });
});
async function useClip(tile: Tile): Promise<void> {
  if (!(await ensureFigure())) return;
  if (await selectClip(tile.id)) togglePlayback();
}
async function drawClips(tiles: readonly Tile[]): Promise<void> {
  const model = previewModel();
  for (const tile of tiles) {
    if (tile.thumb || !model) continue;
    const loaded = await loadClip(tile.id);
    const frame = loaded?.frames[Math.floor((loaded.frames.length - 1) / 2)];
    const image = frame && (await clipThumbnail(model, tile.id, frame));
    if (image) drawnClips.value = { ...drawnClips.value, [tile.id]: image };
  }
}

// -------------------------------------------------------------------- props
type PropTile = Tile & { add: () => Promise<void> | void };
const drawnProps = ref<Record<string, string | null>>({});
const propTiles = computed<PropTile[]>(() => {
  const family = chip.value?.toLowerCase();
  const builtIns = propCatalog
    .filter((p) => (!family || p.family === family) && (!needle.value || `${p.name} ${p.family} ${p.tags.join(" ")}`.toLowerCase().includes(needle.value)))
    .map((p) => ({ id: p.id, name: p.name, thumb: drawnProps.value[p.id], pending: !(p.id in drawnProps.value), add: () => { addProp(p); } }));
  const sourced = visibleVendorProps.value.map((entry) => ({
    id: entry.id, name: entry.name, thumb: vendorPropThumb(entry), add: () => addVendorProp(entry),
  }));
  return [...builtIns, ...sourced];
});
async function drawBuiltInProps(): Promise<void> {
  for (const p of propCatalog) {
    const builder = p.procedural;
    if (!builder || p.id in drawnProps.value) continue;
    const url = await objectThumbnail(p.id, () => buildProp(builder));
    drawnProps.value = { ...drawnProps.value, [p.id]: url };
  }
}
async function placeProp(add: () => Promise<void> | void): Promise<void> {
  const before = props.value.length;
  await add();
  const placed = props.value[props.value.length - 1];
  if (propError.value || props.value.length <= before || !placed) return;
  selectObject(placed.id);
  showToast(`${placed.config.name} added`, true);
}
function discardProp(id: string, name: string): void {
  removeProp(id);
  if (selectedObjectId.value === id) selectObject(null);
  showToast(`${name} removed`, true);
}

// ------------------------------------------------------------------- scenes
type SceneTile = Tile & { state: () => Promise<SceneState>; open: () => Promise<void> };
const drawnScenes = ref<Record<string, string | null>>({});
const sceneTiles = computed<SceneTile[]>(() => {
  const words = chip.value ? SCENE_FILTERS[chip.value] : undefined;
  const premade = allPremadeScenes.value
    .filter((scene) => (!needle.value || scene.name.toLowerCase().includes(needle.value)) && (!words || matchesWords(scene.name, words)))
    .map((scene) => ({ id: `premade:${scene.name}`, name: scene.name, thumb: undefined, state: async () => scene, open: () => loadPremadeScene(scene.name) }));
  const sourced = searchVendorScenes(vendorSceneIndex.value, sceneSearch.value)
    .filter((scene) => !words || matchesWords(`${scene.name} ${scene.category}`, words))
    .map((scene) => ({
      id: scene.id, name: scene.name,
      // Numeric ids ship a thumbnail; scenes added later are drawn instead.
      thumb: /^\d+$/.test(scene.id) ? thumbUrl("scenes", `${scene.id}_thumbnail`) : undefined,
      state: async () => (await loadVendorScene(scene.file, scene.name)).scene,
      open: () => applyVendorScene(scene),
    }));
  return [...premade, ...sourced].map((tile) => ({
    ...tile,
    thumb: tile.thumb ?? drawnScenes.value[tile.id],
    pending: !tile.thumb && !(tile.id in drawnScenes.value),
  }));
});
let sceneRun = 0;
async function drawScenes(tiles: readonly SceneTile[]): Promise<void> {
  const run = ++sceneRun;
  for (const tile of tiles) {
    // A new search or closing the panel stops previews nobody can see.
    if (run !== sceneRun || library.value !== "scenes") return;
    if (tile.thumb || tile.id in drawnScenes.value) continue;
    let url: string | null = null;
    try {
      url = await sceneThumbnail(tile.id, await tile.state());
    } catch {
      url = null;
    }
    drawnScenes.value = { ...drawnScenes.value, [tile.id]: url };
  }
}
async function openScene(name: string, open: () => Promise<void>): Promise<void> {
  await open();
  if (!sceneError.value) showToast(`Opened ${name}`);
}
const mySavedScenes = computed(() =>
  chip.value && chip.value !== MINE ? [] : savedScenes.value.filter((scene: { name: string }) => scene.name.toLowerCase().includes(needle.value)),
);

// -------------------------------------------------------------------- files
const figureFile = ref<HTMLInputElement | null>(null);
const propFile = ref<HTMLInputElement | null>(null);
const sceneFile = ref<HTMLInputElement | null>(null);
const importer = computed(() => {
  switch (tab.value) {
    case "figures": return { name: "Upload a rigged figure", desc: "FBX or GLB. Joints are found automatically.", input: figureFile };
    case "props": return { name: "Import a prop", desc: "OBJ, GLB or GLTF.", input: propFile };
    case "scenes": return { name: "Open a scene file", desc: "Load a scene you saved to disk.", input: sceneFile };
    default: return null;
  }
});
function takeFile(event: Event): File | undefined {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  return file;
}
function onFigureFile(event: Event): void {
  const file = takeFile(event);
  if (!file) return;
  void addFigure({
    ...DEFAULT_LOAD_CONFIG,
    id: `upload:${file.name}:${Date.now()}`,
    name: file.name.replace(/\.(fbx|glb)$/i, ""),
    family: "Uploaded",
    // The fragment carries the extension the loader picks its format from.
    // shortcut: the URL lives for the session, so a saved scene cannot reopen
    // an upload; persist the file to add that.
    path: `${URL.createObjectURL(file)}#${file.name}`,
  });
}
function onPropFile(event: Event): void {
  const file = takeFile(event);
  if (file) void placeProp(() => addPropFromFile(file));
}
function onSceneFile(event: Event): void {
  const file = takeFile(event);
  if (file) void openScene(file.name, () => importSceneFile(file));
}

// ------------------------------------------------------------ on tab change
watch(tab, (name) => {
  if (name === "figures") void loadThumbnails();
  if (name === "poses" && !vendorPoseIndex.value.length) void loadVendorPoseLibrary();
  if (name === "hands" && !bundledHands.value.length) void loadBundledHands();
  if (name === "props") void drawBuiltInProps();
  if (name === "scenes" && !vendorSceneIndex.value.length) void loadVendorSceneLibrary();
}, { immediate: true });

const problem = computed(() => {
  switch (tab.value) {
    case "poses": return vendorPoseError.value ?? poseError.value;
    case "hands": return handError.value || handPoseError.value;
    case "animations": return clipError.value;
    case "props": return propError.value;
    case "scenes": return vendorSceneError.value ?? sceneError.value;
    default: return null;
  }
});
const count = computed(() => {
  const [n, one, many] = {
    figures: [figureTiles.value.length, "figure", "figures"],
    poses: [poseTiles.value.length, "pose", "poses"],
    hands: [handTiles.value.length, "hand pose", "hand poses"],
    animations: [clipTiles.value.length, "motion", "motions"],
    props: [propTiles.value.length, "prop", "props"],
    scenes: [chip.value === MINE ? mySavedScenes.value.length : sceneTiles.value.length, "scene", "scenes"],
  }[tab.value] as [number, string, string];
  return { n, text: `${n.toLocaleString("en")} ${n === 1 ? one : many}` };
});
const isLoading = computed(() =>
  (tab.value === "poses" && !vendorPoseIndex.value.length && !vendorPoseError.value) ||
  (tab.value === "hands" && !bundledHands.value.length && !handError.value) ||
  (tab.value === "scenes" && !vendorSceneIndex.value.length && !vendorSceneError.value) ||
  (tab.value === "animations" && !clipSummaries.value.length && !clipError.value));

function onSearchEscape(event: KeyboardEvent): void {
  if (!query.value) return;
  event.stopPropagation();
  query.value = "";
}
function switchTab(id: LibraryTab): void {
  library.value = id;
  swapping.value = false;
}
</script>

<template>
  <section class="panel library surface" aria-label="Library">
    <input ref="figureFile" type="file" accept=".fbx,.glb" hidden @change="onFigureFile" />
    <input ref="propFile" type="file" accept=".obj,.glb,.gltf" hidden @change="onPropFile" />
    <input ref="sceneFile" type="file" accept=".json,application/json" hidden @change="onSceneFile" />

    <div class="tabs" role="group" aria-label="Library sections">
      <button v-for="t in TABS" :key="t.id" type="button" :class="{ on: t.id === tab }" :aria-pressed="t.id === tab" @click="switchTab(t.id)">
        <UiIcon :name="t.icon" />{{ t.label }}
      </button>
    </div>
    <div class="find-row">
      <label class="find">
        <UiIcon name="search" />
        <input v-model="query" type="search" :placeholder="SEARCH[tab].hint" :aria-label="SEARCH[tab].hint" @keydown.esc="onSearchEscape" />
      </label>
      <button v-if="importer" v-tip="{ name: importer.name, desc: importer.desc }" type="button" class="tb sq" :aria-label="importer.name" @click="importer.input.value?.click()"><UiIcon name="upload" /></button>
      <button v-tip="{ name: 'Close', key: 'Esc' }" type="button" class="tb sq" aria-label="Close library" @click="library = null"><UiIcon name="x" /></button>
    </div>

    <div v-if="tab === 'hands'" class="hand-row">
      <div class="seg" role="group" aria-label="Which hand">
        <button type="button" :class="{ on: !bothHands && handSide === 'Right' }" :aria-pressed="!bothHands && handSide === 'Right'" @click="bothHands = false; setHandSide('Right')"><i class="dot R"></i>Right hand</button>
        <button type="button" :class="{ on: !bothHands && handSide === 'Left' }" :aria-pressed="!bothHands && handSide === 'Left'" @click="bothHands = false; setHandSide('Left')"><i class="dot L"></i>Left hand</button>
        <button type="button" :class="{ on: bothHands }" :aria-pressed="bothHands" @click="bothHands = true">Both</button>
      </div>
      <div class="chips">
        <button v-tip="{ name: 'Copy hands', desc: 'Copies the finger pose of both hands.' }" type="button" class="chip" @click="handClipboard(copyHandPose)">Copy</button>
        <button v-tip="{ name: 'Paste hands', desc: 'Leaves the body as it is.' }" type="button" class="chip" @click="handClipboard(pasteHandOnly)">Paste</button>
        <button type="button" class="chip" @click="handClipboard(resetHands)">Reset hands</button>
      </div>
    </div>
    <div v-if="chips.length" class="chips" role="group" aria-label="Filter">
      <button type="button" class="chip" :class="{ on: !chip }" :aria-pressed="!chip" @click="chip && setChip(chip)">All</button>
      <button v-for="name in chips" :key="name" type="button" class="chip" :class="{ on: chip === name }" :aria-pressed="chip === name" @click="setChip(name)">{{ name }}</button>
    </div>
    <p class="count" aria-live="polite">{{ isLoading ? "Loading…" : tab === "figures" && swapping && selected ? `Pick a figure to replace ${selected.name}` : count.text }}</p>
    <p v-if="problem" class="note warn" role="alert">{{ problem }}</p>

    <div :key="tab" class="pbody">
      <template v-if="tab === 'props' && (props.length || imagePlanes.length)">
        <h3 class="sec">In this scene</h3>
        <div v-for="placed in props" :key="placed.id" class="row-item" :class="{ on: placed.id === selectedObjectId }">
          <button type="button" class="row-name" :aria-label="`Select ${placed.config.name}`" @click="selectObject(placed.id)">{{ placed.config.name }}</button>
          <button v-tip="'Drop to floor'" type="button" class="ib" :disabled="!!placed.attach" :aria-label="`Drop ${placed.config.name} to floor`" @click="dropPropToFloor(placed.id)"><UiIcon name="down" /></button>
          <button v-tip="'Place at the figure\'s feet'" type="button" class="ib" :disabled="!activeModelId || !!placed.attach" :aria-label="`Place ${placed.config.name} at the figure's feet`" @click="placePropAtBone(placed.id, 'LeftFoot')"><UiIcon name="feet" /></button>
          <button v-tip="{ name: placed.attach ? 'Detach' : 'Attach to a joint', desc: placed.attach ? '' : 'Then click a hand, head or hip. The prop follows it.' }" type="button" class="ib" :class="{ on: !!placed.attach }" :aria-label="`${placed.attach ? 'Detach' : 'Attach'} ${placed.config.name}`" @click="toggleAttachToJoint(placed.id)"><UiIcon name="pin" /></button>
          <button v-tip="'Remove'" type="button" class="ib" :aria-label="`Remove ${placed.config.name}`" @click="discardProp(placed.id, placed.config.name)"><UiIcon name="trash" /></button>
        </div>
        <div v-for="plane in imagePlanes" :key="plane.id" class="row-item">
          <UiIcon name="image" /><span class="row-name">{{ plane.name }}</span>
          <button v-tip="'Remove'" type="button" class="ib" :aria-label="`Remove ${plane.name}`" @click="removeImagePlane(plane.id)"><UiIcon name="trash" /></button>
        </div>
        <h3 class="sec">Library</h3>
      </template>
      <template v-if="tab === 'scenes' && mySavedScenes.length">
        <h3 class="sec">Saved in this browser</h3>
        <div v-for="scene in mySavedScenes" :key="scene.name" class="row-item">
          <button type="button" class="row-name" @click="openScene(scene.name, () => openSavedScene(scene.name))">{{ scene.name }}</button>
          <button v-tip="'Delete'" type="button" class="ib" :aria-label="`Delete ${scene.name}`" @click="deleteSavedScene(scene.name)"><UiIcon name="trash" /></button>
        </div>
        <h3 v-if="chip !== MINE" class="sec">Library</h3>
      </template>

      <p v-if="!count.n && !isLoading" class="nothing">
        {{ chip === MINE ? "Scenes you save show up here." : chip === FAVOURITES && !needle ? "Tap the heart on a figure to keep it here." : "Nothing matches. Try another word or filter." }}
      </p>
      <TileGrid v-if="tab === 'figures'" :tiles="figureTiles" :active-id="selected?.modelId" @pick="addFigure($event.config)">
        <template #corner="{ tile }">
          <button v-tip="isFavorite(tile.id) ? 'Remove from favourites' : 'Add to favourites'" type="button" class="fav" :class="{ on: isFavorite(tile.id) }" :aria-label="`Favourite ${tile.name}`" :aria-pressed="isFavorite(tile.id)" @click="toggleFavorite(tile.id)"><UiIcon name="heart" /></button>
        </template>
      </TileGrid>
      <TileGrid v-else-if="tab === 'poses'" :tiles="poseTiles" :active-id="appliedPoseId" @pick="usePose" @shown="drawPoses" />
      <TileGrid v-else-if="tab === 'hands'" :tiles="handTiles" @pick="useHand" @shown="drawHands" />
      <TileGrid v-else-if="tab === 'animations'" :tiles="clipTiles" :active-id="activeClipId" @pick="useClip" @shown="drawClips" @hover="hoveredClip = $event" />
      <TileGrid v-else-if="tab === 'props'" :tiles="propTiles" @pick="placeProp($event.add)" />
      <TileGrid v-else-if="chip !== MINE" wide :tiles="sceneTiles" @pick="openScene($event.name, $event.open)" @shown="drawScenes" />
    </div>
  </section>
</template>
