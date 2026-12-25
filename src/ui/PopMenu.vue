<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";

const open = defineModel<boolean>("open", { default: false });
defineProps<{ up?: boolean; label: string }>();
const root = ref<HTMLElement | null>(null);

const items = () => [...(root.value?.querySelectorAll<HTMLElement>(".menu button:not(:disabled), .menu input") ?? [])];

function onOutside(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}
function onKeydown(event: KeyboardEvent): void {
  if (!open.value) return;
  if (event.key === "Escape") {
    event.stopPropagation();
    open.value = false;
    root.value?.querySelector<HTMLElement>("button")?.focus();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    list[(at + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  }
}
/** Commands close the menu; anything marked data-keep (a swatch, a field) does not. */
function onMenuClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  if (target.closest("button") && !target.closest("[data-keep]")) open.value = false;
}

watch(open, async (isOpen) => {
  if (!isOpen) return window.removeEventListener("pointerdown", onOutside, true);
  window.addEventListener("pointerdown", onOutside, true);
  await nextTick();
  items()[0]?.focus({ preventScroll: true });
});
onBeforeUnmount(() => window.removeEventListener("pointerdown", onOutside, true));
</script>

<template>
  <div ref="root" class="pop" @keydown="onKeydown">
    <slot name="trigger" :toggle="() => (open = !open)" :open="open"></slot>
    <Transition name="pop">
      <div v-if="open" class="menu surface" :class="{ up }" role="group" :aria-label="label" @click="onMenuClick">
        <slot></slot>
      </div>
    </Transition>
  </div>
</template>
