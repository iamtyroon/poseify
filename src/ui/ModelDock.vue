<script setup lang="ts">
import { computed, ref } from "vue";
import { thumbUrl } from "../config/thumbs";
import PopMenu from "./PopMenu.vue";
import UiIcon from "./UiIcon.vue";
import { useWorkspace } from "./workspace";
import { vTip } from "./tooltip";

const { posing, workspace } = useWorkspace();
const {
  objectGizmoMode, setObjectGizmoMode, resetPose, mirrorArmLimb, mirrorLegLimb, switchPoseSides,
  copyPose, pastePose, poseError, clipboardStatus, jointHandlesVisible, setJointHandlesVisible, mode, setMode,
  duplicateSelectedObject, setSelectedObjectColor, toggleObjectHidden, toggleObjectLocked, deleteSelectedObject,
  toggleAttachToJoint, dropPropToFloor, thumbnails, prefs,
} = posing;
const { selected, library, swapping, openLibrary, openTool, showToast } = workspace;

const COLOURS = ["#c9cbd0", "#d9a27e", "#8a5a3c", "#7f9bff", "#e8716a", "#62c072", "#f0c75e"];
const isFigure = computed(() => !!selected.value?.modelId);
const thumb = computed(() => {
  const id = selected.value?.modelId;
  return id ? thumbnails.value[id] ?? (id.startsWith("upload:") ? undefined : thumbUrl("models", id)) : undefined;
});
const mirrorOpen = ref(false);
const moreOpen = ref(false);

function reset(): void {
  resetPose();
  showToast("Pose reset", true);
}
function mirror(run: () => void, done: string): void {
  run();
  showToast(done, true);
}
/** Copy and paste report through these refs; show whichever one they set. */
function clipboard(run: () => void): void {
  poseError.value = null;
  run();
  showToast(poseError.value ?? clipboardStatus.value ?? "");
}
function remove(): void {
  const name = selected.value?.name;
  deleteSelectedObject();
  showToast(`${name} deleted`, true);
}
function toggleLimbs(): void {
  setMode(mode.value === "ik" ? "fk" : "ik");
  showToast(mode.value === "ik" ? "Drag a hand or foot to move the whole limb" : "Turn one joint at a time");
}
</script>

<template>
  <div v-if="selected" class="dock surface" :class="{ compact: !prefs.dockLabels }" role="toolbar" :aria-label="`${selected.name} tools`">
    <button
      v-if="isFigure"
      v-tip="{ name: 'Swap figure', desc: 'Choose another figure. It keeps this pose.' }"
      type="button"
      class="who"
      :class="{ open: library === 'figures' && swapping }"
      :aria-label="`Swap figure, now ${selected.name}`"
      @click="openLibrary('figures', true)"
    >
      <img v-if="thumb" :src="thumb" alt="" />
      <UiIcon v-else name="figure" />
      <span><b>{{ selected.name }}</b><small>{{ selected.hidden ? "Hidden" : selected.locked ? "Locked" : "Swap figure" }}</small></span>
    </button>
    <div v-else class="who">
      <UiIcon name="prop" />
      <span><b>{{ selected.name }}</b><small>{{ selected.hidden ? "Hidden" : selected.locked ? "Locked" : selected.attached ? "Attached" : "Prop" }}</small></span>
    </div>
    <span class="sep"></span>

    <button v-tip="{ name: 'Move', key: 'G', desc: 'Slide it along an axis.' }" type="button" class="tool" :class="{ on: objectGizmoMode === 'translate' }" :aria-pressed="objectGizmoMode === 'translate'" aria-label="Move" @click="setObjectGizmoMode('translate')"><UiIcon name="move" /><span>Move</span></button>
    <button v-tip="{ name: 'Rotate', key: 'Shift R', desc: 'Turn the whole thing.' }" type="button" class="tool" :class="{ on: objectGizmoMode === 'rotate' }" :aria-pressed="objectGizmoMode === 'rotate'" aria-label="Rotate" @click="setObjectGizmoMode('rotate')"><UiIcon name="rotate" /><span>Rotate</span></button>
    <button v-tip="{ name: 'Scale', key: 'S', desc: 'Make it bigger or smaller.' }" type="button" class="tool" :class="{ on: objectGizmoMode === 'scale' }" :aria-pressed="objectGizmoMode === 'scale'" aria-label="Scale" @click="setObjectGizmoMode('scale')"><UiIcon name="scale" /><span>Scale</span></button>
    <span class="sep"></span>

    <template v-if="isFigure">
      <button v-tip="{ name: 'Poses', desc: 'Body poses to start from.' }" type="button" class="tool" :class="{ open: library === 'poses' }" aria-label="Poses" @click="openLibrary('poses')"><UiIcon name="pose" /><span>Poses</span></button>
      <button v-tip="{ name: 'Hands', desc: 'Hand shapes for either hand.' }" type="button" class="tool" :class="{ open: library === 'hands' }" aria-label="Hands" @click="openLibrary('hands')"><UiIcon name="hand" /><span>Hands</span></button>
      <button v-tip="{ name: 'Animations', desc: 'Play a motion, then stop on any frame.' }" type="button" class="tool" :class="{ open: library === 'animations' }" aria-label="Animations" @click="openLibrary('animations')"><UiIcon name="play" /><span>Animate</span></button>
      <span class="sep"></span>

      <PopMenu v-model:open="mirrorOpen" up label="Mirror">
        <template #trigger="{ toggle, open }">
          <button v-tip="{ name: 'Mirror', desc: 'Swap sides, or mirror just the arms or legs.' }" type="button" class="tool" :class="{ open }" :aria-expanded="open" aria-label="Mirror" @click="toggle"><UiIcon name="mirror" /><span>Mirror</span></button>
        </template>
        <button type="button" class="mi" @click="mirror(switchPoseSides, 'Left and right swapped')"><UiIcon name="mirror" />Swap left and right<kbd>X</kbd></button>
        <button type="button" class="mi" @click="mirror(mirrorArmLimb, 'Arms mirrored')"><UiIcon name="mirror" />Mirror arms only</button>
        <button type="button" class="mi" @click="mirror(mirrorLegLimb, 'Legs mirrored')"><UiIcon name="mirror" />Mirror legs only</button>
      </PopMenu>
      <button v-tip="{ name: 'Reset pose', key: 'R', desc: 'Back to the starting pose. Alt R resets only the selected joint.' }" type="button" class="tool" aria-label="Reset pose" @click="reset"><UiIcon name="reset" /><span>Reset</span></button>
      <span class="sep"></span>

      <button v-tip="{ name: jointHandlesVisible ? 'Hide joints' : 'Show joints', desc: 'Red is the figure\'s right, blue its left, green the centre line.' }" type="button" class="tool" :class="{ on: jointHandlesVisible }" :aria-pressed="jointHandlesVisible" aria-label="Joints" @click="setJointHandlesVisible(!jointHandlesVisible)"><UiIcon name="joints" /><span>Joints</span></button>
      <button v-tip="{ name: 'Drag limbs', desc: 'Pull a hand or foot and the whole arm or leg follows (IK). Off, you turn one joint at a time.' }" type="button" class="tool" :class="{ on: mode === 'ik' }" :aria-pressed="mode === 'ik'" aria-label="Drag limbs" @click="toggleLimbs"><UiIcon name="drag" /><span>Drag limbs</span></button>
    </template>
    <template v-else>
      <button v-tip="{ name: selected.attached ? 'Detach' : 'Attach to a joint', desc: selected.attached ? 'Let go of the joint and stand free.' : 'Then click a joint. The prop follows it.' }" type="button" class="tool" :class="{ on: selected.attached }" aria-label="Attach to a joint" @click="toggleAttachToJoint(selected.id)"><UiIcon name="pin" /><span>{{ selected.attached ? "Detach" : "Attach" }}</span></button>
      <button v-tip="{ name: 'Drop to floor' }" type="button" class="tool" :disabled="selected.attached" aria-label="Drop to floor" @click="dropPropToFloor(selected.id)"><UiIcon name="down" /><span>To floor</span></button>
    </template>
    <span class="sep"></span>

    <PopMenu v-model:open="moreOpen" up label="More">
      <template #trigger="{ toggle, open }">
        <button v-tip="{ name: 'More', desc: isFigure ? 'Copy, duplicate, colour, hide, lock, delete.' : 'Duplicate, colour, hide, lock, delete.' }" type="button" class="tool" :class="{ open }" :aria-expanded="open" aria-label="More" @click="toggle"><UiIcon name="more" /><span>More</span></button>
      </template>
      <template v-if="isFigure">
        <button type="button" class="mi" @click="clipboard(copyPose)"><UiIcon name="copy" />Copy pose</button>
        <button type="button" class="mi" @click="clipboard(pastePose)"><UiIcon name="paste" />Paste pose</button>
        <button type="button" class="mi" @click="openTool('groups')"><UiIcon name="group" />Joint groups</button>
        <button type="button" class="mi" @click="openTool('pins')"><UiIcon name="pin" />Pin a hand or foot</button>
        <hr />
      </template>
      <button type="button" class="mi" @click="duplicateSelectedObject()"><UiIcon name="dup" />Duplicate<kbd>Shift D</kbd></button>
      <div class="mi-label"><UiIcon name="drop" />Colour</div>
      <div class="swatches" data-keep>
        <button v-for="colour in COLOURS" :key="colour" v-tip="colour" type="button" :aria-label="`Colour ${colour}`" :style="{ background: colour }" @click="setSelectedObjectColor(colour)"></button>
        <label v-tip="'Any colour'" class="any-colour"><input type="color" aria-label="Any colour" @change="setSelectedObjectColor(($event.target as HTMLInputElement).value)" /></label>
      </div>
      <button type="button" class="mi" @click="setSelectedObjectColor(null)"><UiIcon name="reset" />Original colour</button>
      <button type="button" class="mi" @click="toggleObjectHidden()"><UiIcon name="eye" />{{ selected.hidden ? "Show" : "Hide" }}<kbd>Shift H</kbd></button>
      <button type="button" class="mi" @click="toggleObjectLocked()"><UiIcon name="lock" />{{ selected.locked ? "Unlock" : "Lock" }}<kbd>L</kbd></button>
      <hr />
      <button type="button" class="mi danger" @click="remove"><UiIcon name="trash" />Delete<kbd>Del</kbd></button>
    </PopMenu>
  </div>
</template>
