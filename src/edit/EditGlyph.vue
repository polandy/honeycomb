<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{ name: keyof typeof PATHS }>()

/** The mockup's icons of the tool rail (docs/dev/mockup/minimal-edit/index.html, i-reset and i-code). */
const PATHS = {
	reset: 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4',
	code: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
}

</script>

<template>
	<svg class="edit-glyph" viewBox="0 0 24 24" aria-hidden="true">
		<path :d="PATHS[props.name]" />
	</svg>
</template>

<style scoped>
.edit-glyph {
	width: 20px;
	height: 20px;
	fill: none;
	stroke: currentColor;
	stroke-linecap: round;
	stroke-linejoin: round;
	stroke-width: 2;
}
</style>
