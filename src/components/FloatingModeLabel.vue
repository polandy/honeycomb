<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'

import ModeLabel from './ModeLabel.vue'

const props = defineProps<{
	view: PageView
	progress: { readonly decided: number, readonly total: number } | null
}>()
</script>

<template>
	<div class="floating-mode-label">
		<ModeLabel :view="props.view" :progress="props.progress" />
	</div>
</template>

<style scoped>
.floating-mode-label {
	position: relative;
	z-index: 2;
	height: 0;
	/* The toolbar's own content width, so both turn to the short form together. */
	padding-inline: calc(2 * var(--default-grid-baseline));
	container-type: inline-size;
}

/* Nothing floats over the photos where the label would be its icon (APP-006.9). */
@container (max-width: 1059px) {
	.floating-mode-label .mode-label {
		display: none;
	}
}

/* Beside the navigation toggle, over the photos (APP-006.9). */
.floating-mode-label .mode-label {
	position: absolute;
	inset-block-start: calc(2 * var(--default-grid-baseline));
	inset-inline-start: calc(var(--default-clickable-area) + 3 * var(--default-grid-baseline));
	background: var(--honeycomb-photo-shade);
	color: #fff;
	box-shadow: 0 2px 8px var(--color-box-shadow);
}
</style>
