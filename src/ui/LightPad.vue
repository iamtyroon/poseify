<script setup lang="ts">
import { computed } from "vue";
import { fromPad, toPad, type LightAngles } from "./lightAngles";

const props = defineProps<{ azimuth: number; elevation: number; intensity: number }>();
const emit = defineEmits<{ aim: [angles: LightAngles] }>();

const STEP = 5;
// The handle stays inside the ball, so the rim sits at 42% rather than 50%.
const REACH = 42;
const spot = computed(() => {
  const { x, y } = toPad(props);
  return { left: 50 + x * REACH, top: 50 + y * REACH };
});
const ball = computed(() => ({
  background: `radial-gradient(circle at ${spot.value.left}% ${spot.value.top}%, rgb(255 252 244 / ${0.3 + props.intensity / 9}), #8a8a8b 34%, #343435 68%, #171718 97%)`,
}));

function aim(event: PointerEvent): void {
  const pad = event.currentTarget as HTMLElement;
  if (event.type === "pointerdown") pad.setPointerCapture(event.pointerId);
  else if (!pad.hasPointerCapture(event.pointerId)) return;
  const box = pad.getBoundingClientRect();
  const radius = (box.width * REACH) / 100;
  emit("aim", fromPad((event.clientX - box.left - box.width / 2) / radius, (event.clientY - box.top - box.height / 2) / radius));
}
function nudge(turn: number, lift: number): void {
  emit("aim", {
    azimuth: (props.azimuth + turn + 360) % 360,
    elevation: Math.min(90, Math.max(STEP, props.elevation + lift)),
  });
}
</script>

<template>
  <div
    class="lightpad"
    role="slider"
    tabindex="0"
    aria-label="Light direction. Left and right turn it, up and down raise it."
    aria-valuemin="0"
    aria-valuemax="360"
    :aria-valuenow="Math.round(azimuth)"
    :aria-valuetext="`${Math.round(azimuth)} degrees around, ${Math.round(elevation)} degrees up`"
    :style="ball"
    @pointerdown="aim"
    @pointermove="aim"
    @keydown.left.prevent="nudge(-STEP, 0)"
    @keydown.right.prevent="nudge(STEP, 0)"
    @keydown.up.prevent="nudge(0, STEP)"
    @keydown.down.prevent="nudge(0, -STEP)"
  >
    <i :style="{ left: `${spot.left}%`, top: `${spot.top}%` }"></i>
  </div>
</template>
