<script setup lang="ts">
const on = defineModel<boolean>({ required: true });
defineProps<{ hint?: string }>();
</script>

<template>
  <button type="button" class="switch" role="switch" :aria-checked="on" @click="on = !on">
    <span><slot></slot><small v-if="hint">{{ hint }}</small></span><i></i>
  </button>
</template>
