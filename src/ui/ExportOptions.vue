<script setup lang="ts">
import { computed, ref } from "vue";
import { RENDER_PASSES, type RenderPass } from "../export/RenderPasses";
import { site } from "../config/assets";
import UiIcon from "./UiIcon.vue";
import UiSwitch from "./UiSwitch.vue";
import { useWorkspace } from "./workspace";

const { posing, workspace } = useWorkspace();
const {
  exporting, exportResults, exportError, exportSize, exportTransparent, runExport, exportObjNow, exportSceneObjNow, exportSceneGlbNow,
  download, clearExport, activeModelId, props, models,
} = posing;
const { showToast } = workspace;

const PASSES: Record<RenderPass, { name: string; hint: string }> = {
  regular: { name: "Image", hint: "Your view, without grid or handles" },
  openpose: { name: "OpenPose", hint: "Body stick figure" },
  "openpose-hands": { name: "OpenPose with hands", hint: "Stick figure with fingers" },
  depth: { name: "Depth", hint: "Nearest is brightest" },
  canny: { name: "Outline", hint: "Canny edges" },
  normals: { name: "Normals", hint: "Surface direction as colour" },
};
const SIZES = [512, 1024, 2048];
const picked = ref<RenderPass[]>(["regular"]);
const label = computed(() => {
  const n = picked.value.length;
  if (exporting.value) return "Exporting…";
  return n ? `Export ${n} image${n > 1 ? "s" : ""}` : "Choose an image type";
});

function toggle(pass: RenderPass): void {
  picked.value = picked.value.includes(pass) ? picked.value.filter((p) => p !== pass) : [...picked.value, pass];
}
function saveAll(): void {
  for (const result of exportResults.value) download(result.filename, result.dataUrl);
  showToast(`${exportResults.value.length} images saved`);
}
async function saveObj(wholeScene: boolean): Promise<void> {
  const obj = await (wholeScene ? exportSceneObjNow() : exportObjNow());
  if (!obj) return;
  download(obj.filename, obj.text);
  showToast("3D model saved");
}
async function saveGlb(): Promise<void> {
  const glb = await exportSceneGlbNow();
  if (!glb) return;
  download(glb.filename, glb.data);
  showToast("3D model saved");
}
</script>

<template>
  <div class="panel-body">
    <p v-if="exportError" class="note warn" role="alert">{{ exportError }}</p>
    <template v-if="exportResults.length">
      <p class="note" role="status">{{ exportResults.length }} image{{ exportResults.length > 1 ? "s" : "" }} ready, {{ exportResults[0].width }} × {{ exportResults[0].height }}</p>
      <div>
        <div v-for="result in exportResults" :key="result.pass" class="row-item tall">
          <img :src="result.dataUrl" alt="" /><span class="row-name">{{ PASSES[result.pass].name }}</span>
          <button type="button" class="chip" :aria-label="`Save ${PASSES[result.pass].name}`" @click="download(result.filename, result.dataUrl)">Save</button>
        </div>
      </div>
      <button type="button" class="btn primary" @click="saveAll">{{ exportResults.length > 1 ? "Save all" : "Save" }}</button>
      <button type="button" class="btn" @click="clearExport()">Back to options</button>
    </template>
    <template v-else>
      <p v-if="!models.length && !props.length" class="note warn">Add a figure or prop to export.</p>
      <div class="passes">
        <button v-for="pass in RENDER_PASSES" :key="pass" type="button" class="pass" role="checkbox" :aria-checked="picked.includes(pass)" @click="toggle(pass)">
          <img :src="site(`thumbs/passes/${pass}.webp`)" alt="" />
          <span>{{ PASSES[pass].name }}<small>{{ PASSES[pass].hint }}</small></span>
          <em><UiIcon name="check" /></em>
        </button>
      </div>
      <div class="field">
        <span>Longest side, in pixels</span>
        <div class="seg" role="group" aria-label="Longest side, in pixels">
          <button v-for="size in SIZES" :key="size" type="button" :class="{ on: exportSize === size }" :aria-pressed="exportSize === size" @click="exportSize = size">{{ size }}</button>
        </div>
      </div>
      <UiSwitch v-model="exportTransparent">Transparent background</UiSwitch>
      <button type="button" class="btn primary" :disabled="exporting || (!models.length && !props.length) || !picked.length" @click="runExport(RENDER_PASSES.filter((pass) => picked.includes(pass)))">{{ label }}</button>
      <button type="button" class="btn" :disabled="!activeModelId" @click="saveObj(false)"><UiIcon name="prop" />Save figure as 3D (OBJ)</button>
      <button v-if="props.length || models.length > 1" type="button" class="btn" @click="saveObj(true)"><UiIcon name="scene" />Save whole scene as 3D (OBJ)</button>
      <button type="button" class="btn" :disabled="!models.length && !props.length" @click="saveGlb"><UiIcon name="scene" />Save whole scene in colour (GLB)</button>
    </template>
  </div>
</template>
