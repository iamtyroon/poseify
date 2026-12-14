<script setup lang="ts">
import { computed } from "vue";
import { pageNumbers } from "./pageNumbers";

const props = defineProps<{ count: number }>();
const page = defineModel<number>("page", { required: true });
const pages = computed(() => pageNumbers(page.value, props.count));

function go(target: number): void {
  page.value = Math.min(Math.max(target, 0), props.count - 1);
}
</script>

<template>
  <nav v-if="count > 1" class="page-nav" aria-label="Pages">
    <button type="button" class="step" :disabled="page === 0" aria-label="Previous page" @click="go(page - 1)">&lsaquo;</button>
    <template v-for="(p, i) in pages" :key="p ?? `gap-${i}`">
      <span v-if="p === null" class="gap" aria-hidden="true">&hellip;</span>
      <button
        v-else
        type="button"
        class="num"
        :class="{ on: p === page }"
        :aria-current="p === page ? 'page' : undefined"
        @click="go(p)"
      >
        {{ p + 1 }}
      </button>
    </template>
    <button type="button" class="step" :disabled="page >= count - 1" aria-label="Next page" @click="go(page + 1)">&rsaquo;</button>
  </nav>
</template>

<style scoped>
.page-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px;
}

.num,
.step {
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--poseify-text);
  font-size: 13px;
  cursor: pointer;
  transition:
    background-color var(--dur-fast, 140ms) var(--ease-out, ease-out),
    transform var(--dur-fast, 140ms) var(--ease-out, ease-out);
}

.step {
  font-size: 20px;
  line-height: 1;
}

.num:hover,
.step:hover:not(:disabled) {
  background: rgb(255 255 255 / 8%);
}

.num:active,
.step:active:not(:disabled) {
  transform: scale(0.92);
}

.num.on {
  background: var(--poseify-accent);
  color: #0e1014;
  font-weight: 600;
}

.step:disabled {
  opacity: 0.3;
  cursor: default;
}

.gap {
  color: var(--poseify-text-dim);
  padding: 0 4px;
}
</style>
