<script setup lang="ts">
import { ICONS, type IconName } from "./icons";
defineProps<{ name: IconName }>();
</script>

<template>
  <!-- ICONS is a constant in this repository, never user input. -->
  <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" v-html="ICONS[name]"></svg>
</template>
