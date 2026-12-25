<script setup lang="ts">
import { ref } from "vue";
import PopMenu from "./PopMenu.vue";
import UiIcon from "./UiIcon.vue";
import { vTip } from "./tooltip";
import { useWorkspace } from "./workspace";

const emit = defineEmits<{ image: [] }>();
const { posing, workspace } = useWorkspace();
const { sceneName, sceneSaved, saveCurrentScene, exportCurrentScene, undo, redo, canUndo, canRedo, openSettings, sceneError } = posing;
const { library, swapping, tool, isEmpty, openLibrary, openTool, showToast } = workspace;

const saveOpen = ref(false);
function save(): void {
  if (saveCurrentScene()) showToast("Saved in this browser");
  else showToast(sceneError.value ?? "Could not save the scene");
  saveOpen.value = false;
}
function saveFile(): void {
  exportCurrentScene();
  showToast("Scene file saved");
}
</script>

<template>
  <div class="top left surface" role="toolbar" aria-label="Add">
    <button v-tip="{ name: 'Add a figure', desc: 'People, anime, animals and robots.' }" type="button" class="tb" :class="{ on: library === 'figures' && !swapping }" @click="openLibrary('figures')"><UiIcon name="figure" />Figure</button>
    <button v-tip="{ name: 'Add a prop', desc: 'Furniture, weapons, clothing and more.' }" type="button" class="tb" :class="{ on: library === 'props' }" @click="openLibrary('props')"><UiIcon name="prop" />Prop</button>
    <button v-tip="{ name: 'Open a scene', desc: 'Ready-made scenes and the ones you saved.' }" type="button" class="tb" :class="{ on: library === 'scenes' }" @click="openLibrary('scenes')"><UiIcon name="scene" />Scene</button>
    <button v-tip="{ name: 'Add a reference image', desc: 'Place a picture in the scene to compose against.' }" type="button" class="tb" @click="emit('image')"><UiIcon name="image" />Image</button>
  </div>
  <p v-if="!isEmpty" class="scene-title"><b>{{ sceneName }}</b> {{ sceneSaved ? "Saved" : "Not saved" }}</p>
  <div class="top right surface" role="toolbar" aria-label="Scene">
    <button v-tip="{ name: 'Undo', key: 'Ctrl Z' }" type="button" class="tb sq" :disabled="!canUndo" aria-label="Undo" @click="undo()"><UiIcon name="undo" /></button>
    <button v-tip="{ name: 'Redo', key: 'Ctrl Shift Z' }" type="button" class="tb sq" :disabled="!canRedo" aria-label="Redo" @click="redo()"><UiIcon name="redo" /></button>
    <span class="sep"></span>
    <button v-tip="{ name: 'Camera', desc: 'Lens, saved views and camera lock.' }" type="button" class="tb" :class="{ on: tool === 'camera' }" aria-label="Camera" @click="openTool('camera')"><UiIcon name="camera" /><span>Camera</span></button>
    <button v-tip="{ name: 'Light', desc: 'Direction, brightness and shadows.' }" type="button" class="tb" :class="{ on: tool === 'light' }" aria-label="Light" @click="openTool('light')"><UiIcon name="light" /><span>Light</span></button>
    <span class="sep"></span>
    <PopMenu v-model:open="saveOpen" label="Save scene">
      <template #trigger="{ toggle, open }">
        <button v-tip="'Save scene'" type="button" class="tb" :class="{ on: open }" :aria-expanded="open" aria-label="Save scene" @click="toggle"><UiIcon name="save" /><span>Save</span></button>
      </template>
      <form class="save-form" @submit.prevent="save">
        <label class="field"><span>Scene name</span><input v-model="sceneName" data-keep /></label>
        <button type="submit" class="btn primary" data-keep>Save in this browser</button>
        <button type="button" class="btn" @click="saveFile">Save as a file</button>
        <p class="note">Saved scenes are listed under Scenes.</p>
      </form>
    </PopMenu>
    <button v-tip="{ name: 'Export', desc: 'Images, pose maps or a 3D model.' }" type="button" class="tb primary" :aria-pressed="tool === 'export'" aria-label="Export" @click="openTool('export')"><UiIcon name="down" /><span>Export</span></button>
    <button v-tip="{ name: 'Settings', key: 'Ctrl ,', desc: 'Preferences and keyboard shortcuts.' }" type="button" class="tb sq" aria-label="Settings" @click="openSettings()"><UiIcon name="gear" /></button>
  </div>
</template>
