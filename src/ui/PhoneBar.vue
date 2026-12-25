<script setup lang="ts">
import { ref } from "vue";
import PopMenu from "./PopMenu.vue";
import UiIcon from "./UiIcon.vue";
import type { IconName } from "./icons";
import { useWorkspace, type LibraryTab } from "./workspace";

const emit = defineEmits<{ image: [] }>();
const { posing, workspace } = useWorkspace();
const {
  objectGizmoMode, setObjectGizmoMode, mode, setMode, resetPose, switchPoseSides, deleteSelectedObject,
  toggleAttachToJoint, duplicateSelectedObject, copyPose, pastePose,
} = posing;
const { library, selected, openLibrary, openTool, showToast } = workspace;

const TABS: { id: LibraryTab; icon: IconName; label: string }[] = [
  { id: "figures", icon: "figure", label: "Figure" },
  { id: "poses", icon: "pose", label: "Poses" },
  { id: "hands", icon: "hand", label: "Hands" },
  { id: "props", icon: "prop", label: "Props" },
];
const MODES = [
  { id: "translate", icon: "move", label: "Move" },
  { id: "rotate", icon: "rotate", label: "Rotate" },
  { id: "scale", icon: "scale", label: "Scale" },
] as const;
const moreOpen = ref(false);
function run(action: () => void, done: string): void {
  action();
  showToast(done, true);
}
</script>

<template>
  <div v-if="selected" class="phone-modes surface" role="toolbar" :aria-label="`${selected.name} tools`">
    <button v-for="m in MODES" :key="m.id" type="button" :class="{ on: objectGizmoMode === m.id }" :aria-pressed="objectGizmoMode === m.id" :aria-label="m.label" @click="setObjectGizmoMode(m.id)"><UiIcon :name="m.icon" /></button>
    <button v-if="selected.modelId" type="button" :class="{ on: mode === 'ik' }" :aria-pressed="mode === 'ik'" aria-label="Drag limbs" @click="setMode(mode === 'ik' ? 'fk' : 'ik')"><UiIcon name="drag" /></button>
  </div>
  <nav class="phone-tabs" aria-label="Library and tools">
    <button v-for="t in TABS" :key="t.id" type="button" :class="{ on: library === t.id }" :aria-pressed="library === t.id" @click="openLibrary(t.id)"><UiIcon :name="t.icon" />{{ t.label }}</button>
    <PopMenu v-model:open="moreOpen" up label="More">
      <template #trigger="{ toggle, open }">
        <button type="button" :class="{ on: open }" :aria-expanded="open" @click="toggle"><UiIcon name="more" />More</button>
      </template>
      <button type="button" class="mi" @click="openLibrary('animations')"><UiIcon name="play" />Animations</button>
      <button type="button" class="mi" @click="openLibrary('scenes')"><UiIcon name="scene" />Scenes</button>
      <button type="button" class="mi" @click="emit('image')"><UiIcon name="image" />Reference image</button>
      <template v-if="selected">
        <hr />
        <template v-if="selected.modelId">
          <button type="button" class="mi" @click="run(switchPoseSides, 'Left and right swapped')"><UiIcon name="mirror" />Swap left and right</button>
          <button type="button" class="mi" @click="run(resetPose, 'Pose reset')"><UiIcon name="reset" />Reset pose</button>
          <button type="button" class="mi" @click="copyPose()"><UiIcon name="copy" />Copy pose</button>
          <button type="button" class="mi" @click="pastePose()"><UiIcon name="paste" />Paste pose</button>
          <button type="button" class="mi" @click="openTool('groups')"><UiIcon name="group" />Joint groups</button>
          <button type="button" class="mi" @click="openTool('pins')"><UiIcon name="pin" />Pin a hand or foot</button>
        </template>
        <button v-else type="button" class="mi" @click="toggleAttachToJoint(selected.id)"><UiIcon name="pin" />{{ selected.attached ? "Detach" : "Attach to a joint" }}</button>
        <button type="button" class="mi" @click="duplicateSelectedObject()"><UiIcon name="dup" />Duplicate</button>
        <button type="button" class="mi danger" @click="run(deleteSelectedObject, `${selected.name} deleted`)"><UiIcon name="trash" />Delete</button>
      </template>
    </PopMenu>
  </nav>
</template>
