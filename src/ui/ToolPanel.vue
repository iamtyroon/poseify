<script setup lang="ts">
import { computed, ref } from "vue";
import BodyMap from "./BodyMap.vue";
import ExportOptions from "./ExportOptions.vue";
import LightPad from "./LightPad.vue";
import PinOptions from "./PinOptions.vue";
import UiIcon from "./UiIcon.vue";
import UiSwitch from "./UiSwitch.vue";
import { jointLabel } from "../posing/jointLabels";
import { vTip } from "./tooltip";
import { useWorkspace } from "./workspace";

const { posing, workspace } = useWorkspace();
const {
  fov, setFov, frameScene, resetCamera, cameraLocked, toggleCameraLock, cameraError, prefs,
  saveCameraPreset, applyCameraPreset, renameCameraPreset, deleteCameraPreset, takeScreenshot, download,
  light, setLight, lightGizmoVisible, setLightGizmo,
  groupableBones, groupDraftBones, groupDraftName, createGroup, jointGroups, deleteGroup, resetGroup, groupStatus,
} = posing;
const { tool, showToast } = workspace;

const TITLES = { camera: "Camera", light: "Light", export: "Export", groups: "Joint groups", pins: "Pin a hand or foot" };
const title = computed(() => (tool.value ? TITLES[tool.value] : ""));

const LENSES = [{ fov: 24, name: "Portrait" }, { fov: 50, name: "Natural" }, { fov: 84, name: "Wide" }];
const LIGHTS = [
  { name: "Top", azimuth: 0, elevation: 88 },
  { name: "Side", azimuth: 90, elevation: 25 },
  { name: "Rim", azimuth: 200, elevation: 25 },
  { name: "Three-quarter", azimuth: 40, elevation: 55 },
];
const fill = (value: number, min: number, max: number) => ({ "--v": `${((value - min) / (max - min)) * 100}%` });
const number = (event: Event) => Number((event.target as HTMLInputElement).value);

function saveView(): void {
  // First unused number, so deleting "View 1" never overwrites "View 2".
  const taken = new Set(prefs.value.cameraPresets.map((preset) => preset.name));
  let next = 1;
  while (taken.has(`View ${next}`)) next += 1;
  if (saveCameraPreset(`View ${next}`)) showToast(`Saved View ${next}`);
}
const renaming = ref<string | null>(null);
const draft = ref("");
const vFocus = { mounted: (el: HTMLInputElement) => el.select() };
function startRename(name: string): void {
  renaming.value = name;
  draft.value = name;
}
function finishRename(): void {
  const from = renaming.value;
  renaming.value = null;
  if (from) renameCameraPreset(from, draft.value);
}
function screenshot(): void {
  const shot = takeScreenshot();
  if (!shot) return;
  download("poseify-viewport.png", shot);
  showToast("Screenshot saved");
}
</script>

<template>
  <section class="panel tool-panel surface" :aria-label="title">
    <header class="panel-head">
      <h2>{{ title }}</h2>
      <button v-tip="{ name: 'Close', key: 'Esc' }" type="button" class="ib" :aria-label="`Close ${title}`" @click="tool = null"><UiIcon name="x" /></button>
    </header>

    <div v-if="tool === 'camera'" class="panel-body">
      <label class="field">
        <span>Field of view <b>{{ Math.round(fov) }}°</b></span>
        <input type="range" min="10" max="110" step="1" :value="fov" :style="fill(fov, 10, 110)" @input="setFov(number($event))" />
      </label>
      <div class="seg" role="group" aria-label="Lens">
        <button v-for="lens in LENSES" :key="lens.name" type="button" :class="{ on: Math.round(fov) === lens.fov }" :aria-pressed="Math.round(fov) === lens.fov" @click="setFov(lens.fov)">{{ lens.name }}</button>
      </div>
      <div class="pair">
        <button v-tip="{ name: 'Frame scene', key: 'H' }" type="button" class="btn" @click="frameScene()"><UiIcon name="frame" />Frame scene</button>
        <button type="button" class="btn" @click="resetCamera()"><UiIcon name="reset" />Reset</button>
      </div>
      <UiSwitch :model-value="cameraLocked" hint="Stops accidental orbiting while you pose" @update:model-value="toggleCameraLock()">Lock camera</UiSwitch>
      <div>
        <h3 class="sec">Saved views</h3>
        <p v-if="cameraError" class="note warn" role="alert">{{ cameraError }}</p>
        <div v-for="preset in prefs.cameraPresets" :key="preset.name" class="row-item">
          <input v-if="renaming === preset.name" v-model="draft" v-focus autofocus class="row-name" :aria-label="`Rename ${preset.name}`" @keydown.enter.prevent="finishRename" @keydown.esc.stop="renaming = null" @blur="finishRename" />
          <button v-else type="button" class="row-name" @click="applyCameraPreset(preset)">{{ preset.name }}</button>
          <button v-tip="'Rename'" type="button" class="ib" :aria-label="`Rename ${preset.name}`" @click="startRename(preset.name)"><UiIcon name="pencil" /></button>
          <button v-tip="'Delete'" type="button" class="ib" :aria-label="`Delete ${preset.name}`" @click="deleteCameraPreset(preset.name)"><UiIcon name="trash" /></button>
        </div>
        <p v-if="!prefs.cameraPresets.length" class="note">Save an angle here to come back to it later.</p>
      </div>
      <button type="button" class="btn" @click="saveView"><UiIcon name="camera" />Save this view</button>
      <button v-tip="{ name: 'Screenshot', desc: 'The view as it looks now, grid and handles included.' }" type="button" class="btn" @click="screenshot"><UiIcon name="image" />Screenshot</button>
    </div>

    <div v-else-if="tool === 'light'" class="panel-body">
      <LightPad :azimuth="light.azimuth" :elevation="light.elevation" :intensity="light.intensity" @aim="setLight" />
      <p class="note centre">Drag the sun around the ball.<br />The middle is overhead, the bottom is the front.</p>
      <label class="field">
        <span>Brightness <b>{{ light.intensity.toFixed(1) }}</b></span>
        <input type="range" min="0" max="6" step="0.1" :value="light.intensity" :style="fill(light.intensity, 0, 6)" @input="setLight({ intensity: number($event) })" />
      </label>
      <div>
        <h3 class="sec">Quick setups</h3>
        <div class="pair">
          <button v-for="setup in LIGHTS" :key="setup.name" type="button" class="btn" @click="setLight({ azimuth: setup.azimuth, elevation: setup.elevation })">{{ setup.name }}</button>
        </div>
      </div>
      <UiSwitch :model-value="light.castShadows" @update:model-value="setLight({ castShadows: $event })">Cast shadows</UiSwitch>
      <UiSwitch :model-value="lightGizmoVisible" @update:model-value="setLightGizmo($event)">Show light in the scene</UiSwitch>
    </div>

    <ExportOptions v-else-if="tool === 'export'" />
    <PinOptions v-else-if="tool === 'pins'" />

    <div v-else-if="tool === 'groups'" class="panel-body">
      <p class="note">Pick joints on the body and name the group. You can then reset them together.</p>
      <p v-if="!groupableBones.length" class="note warn">Select a figure first.</p>
      <BodyMap v-else v-model="groupDraftBones" :joints="groupableBones" />
      <div class="key"><span><i class="dot R"></i>Right</span><span><i class="dot L"></i>Left</span><span><i class="dot C"></i>Centre</span></div>
      <p class="picked">{{ groupDraftBones.length ? groupDraftBones.map(jointLabel).join(", ") : "No joints picked" }}</p>
      <form class="find-row flush" @submit.prevent="createGroup()">
        <label class="find"><input v-model="groupDraftName" placeholder="Group name" aria-label="Group name" /></label>
        <button type="submit" class="btn primary" :disabled="!groupDraftName.trim() || !groupDraftBones.length">Add</button>
      </form>
      <div v-if="jointGroups.length">
        <div v-for="group in jointGroups" :key="group.id" class="row-item">
          <span class="row-name">{{ group.name }} <small>{{ group.bones.length }} joints</small></span>
          <button v-tip="'Reset these joints'" type="button" class="ib" :aria-label="`Reset ${group.name}`" @click="resetGroup(group.id)"><UiIcon name="reset" /></button>
          <button v-tip="'Delete group'" type="button" class="ib" :aria-label="`Delete group ${group.name}`" @click="deleteGroup(group.id)"><UiIcon name="trash" /></button>
        </div>
      </div>
      <p v-if="groupStatus" class="note" role="status">{{ groupStatus }}</p>
    </div>
  </section>
</template>
