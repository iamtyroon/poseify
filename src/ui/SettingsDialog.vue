<script setup lang="ts">
import { onMounted, ref } from "vue";
import { SHORTCUT_GROUPS } from "../prefs/Shortcuts";
import UiIcon from "./UiIcon.vue";
import UiSwitch from "./UiSwitch.vue";
import { useWorkspace } from "./workspace";

const props = defineProps<{ tab: "general" | "shortcuts" }>();
const { posing } = useWorkspace();
const { prefs, setPref, settingsOpen } = posing;
const tab = ref(props.tab);
const dialog = ref<HTMLDialogElement | null>(null);
// showModal traps focus, closes on Escape and gives focus back afterwards.
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog ref="dialog" class="settings surface" aria-label="Settings" @close="settingsOpen = false" @click.self="dialog?.close()" @keydown.stop>
    <header class="panel-head">
      <h2>Settings</h2>
      <button type="button" class="ib" aria-label="Close settings" @click="dialog?.close()"><UiIcon name="x" /></button>
    </header>
    <div class="settings-cols">
      <nav aria-label="Settings sections">
        <button type="button" :class="{ on: tab === 'general' }" :aria-pressed="tab === 'general'" @click="tab = 'general'">General</button>
        <button type="button" :class="{ on: tab === 'shortcuts' }" :aria-pressed="tab === 'shortcuts'" @click="tab = 'shortcuts'">Shortcuts</button>
      </nav>
      <div v-if="tab === 'general'" class="settings-body">
        <UiSwitch :model-value="prefs.dockLabels" hint="Turn off to show icons only" @update:model-value="setPref('dockLabels', $event)">Names under the dock icons</UiSwitch>
        <UiSwitch :model-value="prefs.snapPropsByDefault" @update:model-value="setPref('snapPropsByDefault', $event)">Drop new props to the floor</UiSwitch>
        <UiSwitch :model-value="prefs.exportTransparencyDefault" hint="Applies the next time you open Poseify" @update:model-value="setPref('exportTransparencyDefault', $event)">Export with a transparent background</UiSwitch>
      </div>
      <div v-else class="settings-body">
        <section v-for="group in SHORTCUT_GROUPS" :key="group.title">
          <h3 class="sec">{{ group.title }}</h3>
          <dl class="keys">
            <div v-for="row in group.rows" :key="row.label"><dt>{{ row.label }}</dt><dd><kbd v-for="key in row.keys" :key="key">{{ key }}</kbd></dd></div>
          </dl>
        </section>
      </div>
    </div>
  </dialog>
</template>
