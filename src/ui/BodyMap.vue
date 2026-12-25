<script setup lang="ts">
import { jointLabel } from "../posing/jointLabels";
import { vTip } from "./tooltip";

const props = defineProps<{ joints: readonly string[] }>();
const picked = defineModel<string[]>({ required: true });

// The figure faces you, so its right side is on your left.
const CENTRE: Record<string, [number, number]> = {
  Head: [150, 34], Neck: [150, 66], Spine2: [150, 92], Spine1: [150, 118], Spine: [150, 144], Hips: [150, 172],
};
const RIGHT: Record<string, [number, number]> = {
  Shoulder: [132, 80], Arm: [108, 86], ForeArm: [68, 90], Hand: [28, 94],
  UpLeg: [132, 186], Leg: [128, 246], Foot: [124, 306], ToeBase: [112, 322],
};
const at = (bone: string): [number, number] | undefined => {
  const [, side, part] = /^(Left|Right)(.+)$/.exec(bone) ?? [];
  if (!side) return CENTRE[bone];
  const spot = RIGHT[part];
  return spot && (side === "Right" ? spot : [300 - spot[0], spot[1]]);
};
const sideOf = (bone: string): string => (bone.startsWith("Right") ? "R" : bone.startsWith("Left") ? "L" : "C");

function toggle(bone: string): void {
  picked.value = picked.value.includes(bone)
    ? picked.value.filter((other) => other !== bone)
    : [...picked.value, bone];
}
</script>

<template>
  <div class="bodymap">
    <svg viewBox="0 0 300 340" aria-hidden="true">
      <circle cx="150" cy="34" r="22" />
      <path class="torso" d="M118 86h64l-10 58 4 34h-52l4-34z" />
      <path class="limb" d="M108 86 68 90 28 94M192 86l40 4 40 4M134 184l-6 62-4 60-10 14M166 184l6 62 4 60 10 14" />
    </svg>
    <template v-for="bone in props.joints" :key="bone">
      <button
        v-if="at(bone)"
        v-tip="jointLabel(bone)"
        type="button"
        class="joint"
        :class="[sideOf(bone), { on: picked.includes(bone) }]"
        :style="{ left: `${at(bone)![0] / 3}%`, top: `${at(bone)![1] / 3.4}%` }"
        :aria-label="jointLabel(bone)"
        :aria-pressed="picked.includes(bone)"
        @click="toggle(bone)"
      ></button>
    </template>
  </div>
</template>
