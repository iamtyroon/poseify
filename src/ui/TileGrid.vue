<script setup lang="ts" generic="T extends Tile">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Tile } from "./tile";

// Libraries run to thousands of entries, so tiles are added a batch at a time
// as the end of the list scrolls into view.
const BATCH = 36;

const props = defineProps<{ tiles: readonly T[]; activeId?: string | null; wide?: boolean }>();
const emit = defineEmits<{ pick: [tile: T]; hover: [id: string | null]; shown: [tiles: readonly T[]] }>();

const limit = ref(BATCH);
const visible = computed(() => props.tiles.slice(0, limit.value));
// A thumbnail arriving also makes a new list; only a different result set
// should go back to the first batch.
watch(() => `${props.tiles.length}:${props.tiles[0]?.id}`, () => { limit.value = BATCH; });
watch(visible, (tiles) => emit("shown", tiles), { immediate: true });

const end = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (!end.value) return;
  observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && limit.value < props.tiles.length) limit.value += BATCH;
    },
    { root: end.value.closest(".pbody"), rootMargin: "400px" },
  );
  observer.observe(end.value);
});
// The observer only reports changes; look again in case the new batch still
// does not fill the panel.
watch(visible, () => {
  if (!observer || !end.value) return;
  observer.unobserve(end.value);
  observer.observe(end.value);
}, { flush: "post" });
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div>
    <div class="tiles" :class="{ wide }">
      <div v-for="tile in visible" :key="tile.id" class="tile-cell">
        <button
          type="button"
          class="tile"
          :class="{ on: tile.id === activeId }"
          :aria-pressed="tile.id === activeId"
          :disabled="tile.busy"
          @click="emit('pick', tile)"
          @pointerenter="emit('hover', tile.id)"
          @pointerleave="emit('hover', null)"
          @focus="emit('hover', tile.id)"
          @blur="emit('hover', null)"
        >
          <span class="tile-image" :class="{ pending: tile.pending }">
            <img v-if="tile.thumb" :src="tile.thumb" alt="" loading="lazy" draggable="false" />
            <span v-if="tile.badge" class="tile-badge">{{ tile.badge }}</span>
          </span>
          <span class="tile-name">{{ tile.busy ? "Adding…" : tile.name }}</span>
        </button>
        <slot name="corner" :tile="tile"></slot>
      </div>
    </div>
    <div ref="end" class="tiles-end"></div>
  </div>
</template>
