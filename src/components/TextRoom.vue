<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{
	/** The widest text its parent can show, whose width the parent keeps. */
	text: string
}>()
</script>

<template>
	<span class="text-room" aria-hidden="true" :data-room="props.text" />
</template>

<style scoped>
/* Drawn, so the text is not there twice; it takes width but no line. */
.text-room {
	display: block;
	height: 0;
	overflow: hidden;
	visibility: hidden;
}

.text-room::after {
	content: attr(data-room);
}
</style>
