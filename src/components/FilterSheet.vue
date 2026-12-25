<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { closesOnSwipe } from '../logic/filter-sheet.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Whether the sheet shows (docs/dev/ux/disclosure-and-time-jump.md §2). */
	open: boolean
	/** The id the toolbar button names in `aria-controls`. */
	id: string
	/** The matching count after the title, e.g. *1,234 photos*; empty while counting. */
	count: string
}>()

const emit = defineEmits<{
	close: []
}>()

let grabbedAt: number | null = null

/** Takes the handle, keeping the pointer's release on it however far the swipe goes. */
function grab(event: PointerEvent) {
	grabbedAt = event.clientY
	if (event.currentTarget instanceof Element && event.currentTarget.isConnected) {
		event.currentTarget.setPointerCapture?.(event.pointerId)
	}
}

/** Closes on a swipe down of the handle, ignoring a release without a press. */
function release(event: PointerEvent) {
	if (grabbedAt !== null && closesOnSwipe(grabbedAt, event.clientY)) {
		emit('close')
	}
	grabbedAt = null
}
</script>

<template>
	<div
		:id="props.id"
		class="filter-sheet"
		:class="{ 'filter-sheet--open': props.open }"
		role="dialog"
		aria-modal="false"
		:aria-label="t('honeycomb', 'Filters')"
		:inert="!props.open"
		@keydown.esc.stop="emit('close')">
		<div
			class="filter-sheet__handle"
			aria-hidden="true"
			@pointerdown="grab"
			@pointerup="release"
			@pointercancel="grabbedAt = null">
			<i />
		</div>
		<div class="filter-sheet__head">
			<h2 class="filter-sheet__title">
				{{ t('honeycomb', 'Filters') }}<template v-if="props.count !== ''">
					· <span class="filter-sheet__count">{{ props.count }}</span>
				</template>
			</h2>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Done'))" @click="emit('close')">
				{{ t('honeycomb', 'Done') }}
			</NcButton>
		</div>
		<div class="filter-sheet__body">
			<slot />
		</div>
	</div>
</template>

<style scoped>
.filter-sheet {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 5;
	display: flex;
	flex-direction: column;
	max-height: 55vh;
	border-radius: var(--border-radius-container-large, 16px) var(--border-radius-container-large, 16px) 0 0;
	background: var(--color-main-background);
	box-shadow: 0 -4px 16px var(--color-box-shadow);
	transform: translateY(105%);
	visibility: hidden;
	transition: transform 180ms cubic-bezier(.3, 0, 1, 1), visibility 0s linear 180ms;
}

.filter-sheet--open {
	transform: none;
	visibility: visible;
	transition: transform 220ms cubic-bezier(.2, 0, 0, 1);
}

.filter-sheet__handle {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	height: 22px;
	touch-action: none;
	cursor: grab;
}

.filter-sheet__handle i {
	width: 40px;
	height: 5px;
	border-radius: 3px;
	background: var(--color-border-maxcontrast);
}

.filter-sheet__head {
	flex: none;
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: 0 calc(3 * var(--default-grid-baseline)) calc(1.5 * var(--default-grid-baseline));
}

.filter-sheet__title {
	flex: 1;
	margin: 0;
	font-size: 16px;
}

.filter-sheet__count {
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-weight: normal;
	font-variant-numeric: tabular-nums;
}

.filter-sheet__body {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	padding-bottom: calc(3 * var(--default-grid-baseline));
}

.filter-sheet__body :deep(.filter-bar) {
	margin: 0;
	border: 0;
}

@media (prefers-reduced-motion: reduce) {
	.filter-sheet,
	.filter-sheet--open {
		transition: none;
	}
}
</style>
