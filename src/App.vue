<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, useTemplateRef, watch } from "vue";
import { usePosing } from "./composables/usePosing";
import LibraryPanel from "./ui/LibraryPanel.vue";
import ModelDock from "./ui/ModelDock.vue";
import PhoneBar from "./ui/PhoneBar.vue";
import SettingsDialog from "./ui/SettingsDialog.vue";
import StartScreen from "./ui/StartScreen.vue";
import ToolPanel from "./ui/ToolPanel.vue";
import TopBar from "./ui/TopBar.vue";
import UiIcon from "./ui/UiIcon.vue";
import { vTip } from "./ui/tooltip";
import { POSING, WORKSPACE, createWorkspace } from "./ui/workspace";

const posing = usePosing();
const workspace = createWorkspace(posing);
provide(POSING, posing);
provide(WORKSPACE, workspace);

const {
  init, loadClips, refreshSavedScenes, handleShortcutKey, loadingId, error, undo,
  attachModeActive, attachError, attachStatus, addImagePlane, settingsOpen,
  activeClipId, playing, clipTime, clipDuration, togglePlayback, seekClip, closeClip,
} = posing;
const viewportEl = useTemplateRef<HTMLDivElement>("viewportEl");
const { library, tool, toast, showToast, isEmpty } = workspace;

const PHONE = matchMedia("(max-width: 720px)");
const isPhone = ref(PHONE.matches);
const onPhoneChange = (event: MediaQueryListEvent): void => { isPhone.value = event.matches; };

const settingsTab = ref<"general" | "shortcuts">("general");
// While a joint is being picked the prompt stays up; the outcome is a message.
watch(attachStatus, (text) => { if (text && !attachModeActive.value) showToast(text, true); });

watch(settingsOpen, (open) => { if (!open) settingsTab.value = "general"; });

/**
 * Escape closes the panel used last before it deselects anything, but an
 * attach waiting for a joint is always cancelled first.
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === "?") settingsTab.value = "shortcuts";
  if (event.key === "Escape" && !attachModeActive.value && (tool.value || library.value)) {
    if (tool.value) tool.value = null;
    else library.value = null;
    return;
  }
  handleShortcutKey(event);
}

onMounted(() => {
  posing.mount.value = viewportEl.value;
  init();
  void loadClips();
  refreshSavedScenes();
  window.addEventListener("keydown", onKeydown);
  PHONE.addEventListener("change", onPhoneChange);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  PHONE.removeEventListener("change", onPhoneChange);
});

const imageFile = ref<HTMLInputElement | null>(null);
function onImageFile(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) void addImagePlane(file);
}
function keepFrame(): void {
  closeClip(true);
  showToast("Frame kept as the pose", true);
}
</script>

<template>
  <div class="app" :class="{ 'has-library': library, 'has-tool': tool, phone: isPhone }">
    <div ref="viewportEl" class="viewport"></div>
    <input ref="imageFile" type="file" accept="image/*" hidden @change="onImageFile" />

    <StartScreen v-if="isEmpty && !library && !loadingId" />
    <TopBar @image="imageFile?.click()" />

    <div class="dock-area">
      <p v-if="error" class="message warn surface" role="alert">{{ error }}<button type="button" class="ib" aria-label="Dismiss" @click="error = null"><UiIcon name="x" /></button></p>
      <p v-if="attachError || attachModeActive" class="message surface" :class="{ warn: attachError }" role="status">{{ attachError ?? attachStatus }}</p>
      <Transition name="toast">
        <p v-if="toast?.text" class="message surface" role="status">{{ toast.text }}<button v-if="toast.undo" type="button" class="undo" @click="undo(); toast = null">Undo</button></p>
      </Transition>
      <div v-if="activeClipId" class="transport surface" role="group" aria-label="Animation playback">
        <button v-tip="{ name: playing ? 'Pause' : 'Play', key: 'Space' }" type="button" class="ib" :aria-label="playing ? 'Pause' : 'Play'" @click="togglePlayback()"><UiIcon :name="playing ? 'pause' : 'play'" /></button>
        <input type="range" min="0" :max="clipDuration" step="0.01" :value="clipTime" :style="{ '--v': `${clipDuration ? (clipTime / clipDuration) * 100 : 0}%` }" aria-label="Animation time" @input="seekClip(Number(($event.target as HTMLInputElement).value))" />
        <span class="time">{{ clipTime.toFixed(1) }} / {{ clipDuration.toFixed(1) }} s</span>
        <button v-tip="{ name: 'Keep this frame', desc: 'Stops the motion and keeps the current frame as the pose.' }" type="button" class="chip" @click="keepFrame">Keep this frame</button>
        <button v-tip="{ name: 'Remove motion', desc: 'Goes back to the pose you had before.' }" type="button" class="ib" aria-label="Remove motion" @click="closeClip(false)"><UiIcon name="x" /></button>
      </div>
      <ModelDock v-if="!isPhone" />
    </div>

    <Transition name="panel"><LibraryPanel v-if="library" /></Transition>
    <Transition name="panel"><ToolPanel v-if="tool" /></Transition>
    <PhoneBar v-if="isPhone" @image="imageFile?.click()" />
    <SettingsDialog v-if="settingsOpen" :tab="settingsTab" />
  </div>
</template>
