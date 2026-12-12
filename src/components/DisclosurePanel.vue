<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{
	/** Whether the panel shows; its height animates between closed and open (docs/dev/ux/disclosure-and-time-jump.md §1). */
	open: boolean
	/** The id the toolbar button names in `aria-controls`. */
	id: string
}>()
</script>

<template>
	<div :id="props.id" class="disclosure" :class="{ 'disclosure--open': props.open }">
		<div class="disclosure__inner" :inert="!props.open">
			<slot />
		</div>
	</div>
</template>

<style scoped>
/* A grid row from 0fr to 1fr animates the height without measuring it in script. */
.disclosure {
	flex: none;
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows 180ms cubic-bezier(.3, 0, 1, 1);
}

.disclosure--open {
	grid-template-rows: 1fr;
	transition-duration: 220ms;
	transition-timing-function: cubic-bezier(.2, 0, 0, 1);
}

.disclosure__inner {
	overflow: hidden;
	min-height: 0;
	visibility: hidden;
	transition: visibility 0s linear 180ms;
}

.disclosure--open .disclosure__inner {
	visibility: visible;
	transition: none;
}

.disclosure__inner > :deep(*) {
	opacity: 0;
	transition: opacity 180ms linear;
}

.disclosure--open .disclosure__inner > :deep(*) {
	opacity: 1;
	transition-duration: 220ms;
}

@media (prefers-reduced-motion: reduce) {
	.disclosure,
	.disclosure__inner,
	.disclosure__inner > :deep(*),
	.disclosure--open .disclosure__inner > :deep(*) {
		transition: none;
	}
}
</style>
