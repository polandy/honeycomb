<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ShareRect } from '../logic/compare-view.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { computed, useTemplateRef } from 'vue'
import SmallPicture from './SmallPicture.vue'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The small copy's source, the grid's large preview. */
	src: string
	/** The photo and its edit, null for an unedited one. */
	thumb?: { readonly picture: Picture<SourceEntry>, readonly edit: EditWrite | null } | null
	/** The photo's size, for the copy's aspect. */
	image: Size
	/** The visible part of the photo as shares of it. */
	visible: ShareRect
}>(), { thumb: null })

const emit = defineEmits<{
	/** A drag moved the visible part by shares of the photo. */
	move: [dx: number, dy: number]
}>()

/** The copy's long edge in CSS pixels. */
const LONG_EDGE = 160

const size = computed(() => {
	const scale = LONG_EDGE / Math.max(props.image.width, props.image.height, 1)
	return { width: `${props.image.width * scale}px`, height: `${props.image.height * scale}px` }
})
const rect = computed(() => ({ left: `${props.visible.x * 100}%`, top: `${props.visible.y * 100}%`, width: `${props.visible.width * 100}%`, height: `${props.visible.height * 100}%` }))

const frame = useTemplateRef<HTMLElement>('frame')
let last: { x: number, y: number } | null = null

/** Starts a drag; the pane under it does not pan. */
function onDown(event: PointerEvent) {
	event.stopPropagation()
	frame.value?.setPointerCapture?.(event.pointerId)
	last = { x: event.clientX, y: event.clientY }
}

/** Moves the view by the drag, as shares of the copy. */
function onMove(event: PointerEvent) {
	const box = frame.value?.getBoundingClientRect()
	if (last === null || box === undefined || box.width === 0 || box.height === 0) {
		return
	}
	emit('move', (event.clientX - last.x) / box.width, (event.clientY - last.y) / box.height)
	last = { x: event.clientX, y: event.clientY }
}
</script>

<template>
	<div
		ref="frame"
		class="compare-two__navigator"
		role="img"
		:aria-label="t('honeycomb', 'Position in the photo')"
		:style="size"
		@pointerdown="onDown"
		@pointermove="onMove"
		@pointerup="last = null"
		@pointercancel="last = null">
		<SmallPicture
			class="compare-two__navigator-image"
			draggable="false"
			:src="props.src"
			:thumb="props.thumb" />
		<span class="compare-two__navigator-rect" :style="rect" />
	</div>
</template>

<style scoped>
.compare-two__navigator {
	position: absolute;
	right: 8px;
	bottom: 8px;
	border: 1px solid var(--color-border-dark);
	background: var(--color-main-background);
	touch-action: none;
	cursor: move;
}

.compare-two__navigator-image {
	display: block;
	width: 100%;
	height: 100%;
}

.compare-two__navigator-rect {
	position: absolute;
	border: 2px solid var(--color-primary-element);
	box-sizing: border-box;
}
</style>
