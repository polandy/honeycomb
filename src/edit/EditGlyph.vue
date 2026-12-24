<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{ name: keyof typeof PATHS }>()

/** The mockup's icons of the tool rail, the crop tools and the Edited mark (docs/dev/mockup/minimal-edit/index.html, i-reset to i-swap and i-sliders). */
const PATHS = {
	reset: 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4',
	code: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
	crop: 'M7 3v14h14M3 7h14v14',
	turn: 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4',
	flip: 'M12 3v18M9 7L4 17h5zM15 7l5 10h-5z',
	swap: 'M7 20V4M4 7l3-3 3 3M17 4v16M14 17l3 3 3-3',
	sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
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
