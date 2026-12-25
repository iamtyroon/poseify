<script setup lang="ts">
import { computed } from "vue";
import { limbOf } from "../posing/Anchors";
import { jointLabel } from "../posing/jointLabels";
import UiIcon from "./UiIcon.vue";
import { vTip } from "./tooltip";
import { useWorkspace } from "./workspace";

const { posing, workspace } = useWorkspace();
const {
  anchors, anchorDraftBone, anchorDraftTarget, anchorError, createAnchor, deleteAnchor,
  groupableBones, props, models, activeModelId,
} = posing;
const { showToast } = workspace;

const LIMBS = [
  { bone: "RightHand", name: "Right hand", side: "R" },
  { bone: "LeftHand", name: "Left hand", side: "L" },
  { bone: "RightFoot", name: "Right foot", side: "R" },
  { bone: "LeftFoot", name: "Left foot", side: "L" },
];
const limbName = (bone: string): string => LIMBS.find((limb) => limb.bone === bone)?.name ?? jointLabel(bone);
/** Joints outside the limb being pinned; it moves its own joints to reach. */
const targets = computed(() =>
  groupableBones.value.filter((bone) => !anchorDraftBone.value || limbOf(bone) !== anchorDraftBone.value));
const rows = computed(() => anchors.value.map((pin) => {
  const { target } = pin;
  const figure = models.value.find((m) => m.instanceId === pin.figure)?.config.name;
  return {
    id: pin.id,
    limb: limbName(pin.bone),
    to: target.kind === "bone" ? jointLabel(target.name).toLowerCase() : props.value.find((p) => p.id === target.id)?.config.name,
    figure: models.value.length > 1 ? figure : undefined,
  };
}));

function pickLimb(bone: string): void {
  anchorDraftBone.value = bone;
  anchorDraftTarget.value = null;
}
function pin(): void {
  const bone = anchorDraftBone.value;
  if (createAnchor() && bone) showToast(`${limbName(bone)} pinned`);
}
</script>

<template>
  <form class="panel-body" @submit.prevent="pin">
    <p class="note">Put the hand or foot where you want it, then pin it. The limb bends to stay there while you pose the rest.</p>
    <p v-if="!activeModelId" class="note warn">Select a figure first.</p>
    <div class="pair" role="group" aria-label="Hand or foot">
      <button v-for="limb in LIMBS" :key="limb.bone" type="button" class="btn choice" :class="{ on: anchorDraftBone === limb.bone }" :disabled="!groupableBones.includes(limb.bone)" :aria-pressed="anchorDraftBone === limb.bone" @click="pickLimb(limb.bone)"><i class="dot" :class="limb.side"></i>{{ limb.name }}</button>
    </div>
    <label class="field"><span>Hold it to</span>
      <select v-model="anchorDraftTarget" :disabled="!anchorDraftBone">
        <option :value="null">Pick a joint or prop</option>
        <optgroup v-if="props.length" label="Props"><option v-for="prop in props" :key="prop.id" :value="{ kind: 'prop', id: prop.id }">{{ prop.config.name }}</option></optgroup>
        <optgroup label="Joints"><option v-for="bone in targets" :key="bone" :value="{ kind: 'bone', name: bone }">{{ jointLabel(bone) }}</option></optgroup>
      </select>
    </label>
    <button type="submit" class="btn primary" :disabled="!anchorDraftBone || !anchorDraftTarget || !activeModelId">Pin it here</button>
    <p v-if="anchorError" class="note warn" role="alert">{{ anchorError }}</p>
    <div v-if="rows.length">
      <h3 class="sec">Pinned</h3>
      <div v-for="row in rows" :key="row.id" class="row-item">
        <span class="row-name">{{ row.limb }} to {{ row.to }} <small v-if="row.figure">{{ row.figure }}</small></span>
        <button v-tip="'Unpin'" type="button" class="ib" :aria-label="`Unpin ${row.limb}`" @click="deleteAnchor(row.id)"><UiIcon name="x" /></button>
      </div>
    </div>
  </form>
</template>
