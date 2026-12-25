<script setup lang="ts">
import { thumbUrl } from "../config/thumbs";
import { useWorkspace } from "./workspace";

const { workspace } = useWorkspace();
const { openLibrary, library, ensureFigure } = workspace;

async function startWithPose(): Promise<void> {
  if (await ensureFigure()) library.value = "poses";
}
</script>

<template>
  <section class="start" aria-labelledby="start-title">
    <h1 id="start-title">What are you drawing?</h1>
    <p>Start with one of these. You can change everything later.</p>
    <div class="starts">
      <button type="button" class="surface" @click="startWithPose"><img :src="thumbUrl('poses', '3040_0_thumbnail')" alt="" /><b>A posed figure</b><small>Pick a pose from the library</small></button>
      <button type="button" class="surface" @click="openLibrary('figures')"><img :src="thumbUrl('models', 'mannequin_male')" alt="" /><b>A blank figure</b><small>Pose it joint by joint</small></button>
      <button type="button" class="surface" @click="openLibrary('scenes')"><img :src="thumbUrl('scenes', '1889_thumbnail')" alt="" /><b>A full scene</b><small>Figures and props, ready staged</small></button>
    </div>
  </section>
</template>
