<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { EditSource } from './edit-source.ts'
import type { PhotoTier } from './photo-source.ts'

import { onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { imageMember } from '../logic/image-tiers.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { useEditContext } from './edit-context.ts'
import { PHOTO_TIER, releaseSource } from './photo-source.ts'
import { EditingUnavailableError, TextureTooLargeError } from './webgl-support.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	/** The edit to draw; null while it is not read yet. */
	edit: EditWrite | null
	/** The photo's accessible name. */
	name: string
	/** Whether the photo is the one shown, which gets the loupe's sharp preview. */
	current: boolean
}>()

const emit = defineEmits<{
	/** The edited photo shows, on this canvas. */
	drawn: [canvas: HTMLCanvasElement]
	/** This browser could not draw the edit. */
	undrawn: [edit: EditWrite]
}>()

/** The canvas is there once the photo is rendered. */
const ONCE_RENDERED = { immediate: true, flush: 'post' } as const

const context = useEditContext()
const canvas = useTemplateRef<HTMLCanvasElement>('editedPicture')
const source = shallowRef<EditSource | null>(null)
const isPainted = ref(false)
/** The sharpest tier that arrived, drawn or too large for the device. */
let tier: PhotoTier | null = null
/** Counts the loads, so one overtaken by the next photo is dropped. */
let loading = 0

/** Shows other pixels and frees those before. */
function take(next: EditSource | null) {
	const before = source.value
	source.value = next
	if (before !== null) {
		releaseSource(before)
	}
}

/** Draws the edit on the pixels there are. */
function paint() {
	const { edit } = props
	if (context === null || canvas.value === null || source.value === null || edit === null || edit.settings === null) {
		return
	}
	context.painter.paint(canvas.value, source.value, edit.settings)
	isPainted.value = true
	emit('drawn', canvas.value)
}

/** Loads the tiers still missing and draws each; without the sharp one the small one stays. */
async function load(edit: EditWrite) {
	if (context === null) {
		return
	}
	loading += 1
	const mine = loading
	const wanted = props.current ? [PHOTO_TIER.PREVIEW, PHOTO_TIER.LOUPE] : [PHOTO_TIER.PREVIEW]
	const missing = tier === PHOTO_TIER.LOUPE ? [] : wanted.filter((each) => each !== tier)
	try {
		for (const next of missing) {
			const pixels = await context.photos.load(props.picture, context.photos.urlOf(props.picture, next), edit.orientation)
			if (mine !== loading) {
				releaseSource(pixels)
				return
			}
			if (next === PHOTO_TIER.LOUPE && !context.painter.accepts(pixels)) {
				tier = next
				releaseSource(pixels)
				logger.warn('This device cannot take the sharp preview of the edited photo; the small one stays')
				return
			}
			if (edit.settings !== null) {
				await context.painter.prepare(pixels, edit.settings)
			}
			if (mine !== loading) {
				releaseSource(pixels)
				return
			}
			tier = next
			take(pixels)
			paint()
		}
	} catch (error) {
		logger.warn('Could not draw the edited photo', { error })
		if (mine === loading && !isPainted.value) {
			emit('undrawn', edit)
			if (error instanceof EditingUnavailableError && !(error instanceof TextureTooLargeError)) {
				context.sayNotShown()
			}
		}
	}
}

/** Forgets the pixels, which belong to another photo or orientation. */
function drop() {
	loading += 1
	tier = null
	isPainted.value = false
	take(null)
}

watch([() => imageMember(props.picture).fileId, () => props.edit?.orientation], drop)
watch([() => imageMember(props.picture).fileId, () => props.edit, () => props.current], () => {
	const { edit } = props
	if (edit !== null) {
		paint()
		fireAndLog(load(edit), 'draw the edited photo')
	}
}, ONCE_RENDERED)
onBeforeUnmount(drop)
</script>

<template>
	<canvas
		ref="editedPicture"
		class="edited-picture"
		:class="{ 'edited-picture--painted': isPainted }"
		role="img"
		:aria-label="props.name"
		:data-painted="isPainted" />
</template>

<style scoped>
.edited-picture {
	flex: none;
	max-width: none;
	transform-origin: center;
	background: var(--color-background-dark);
}

.edited-picture--painted {
	background: none;
}
</style>
