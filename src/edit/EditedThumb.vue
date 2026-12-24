<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { GridTier } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { ThumbOutcome, ThumbRequest } from './thumb-service.ts'

import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useTurnOf } from '../shared/turn-context.ts'
import { useEditContext } from './edit-context.ts'
import { THUMB_FAILURE } from './thumb-service.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	/** The edit to show; null while it is not read yet. */
	edit: EditWrite | null
	/** The preview tier the plain thumbnail would show. */
	tier: GridTier
	/** Whether it is on screen, not just near it. */
	visible: boolean
}>()

const emit = defineEmits<{
	/** The photo's preview could not be loaded. */
	unloaded: []
}>()

/** What the element shows: a render held under its key, or the unedited preview where none can be made. */
interface Shown {
	readonly key: string
	readonly url: string
	readonly isPlain: boolean
}

const context = useEditContext()
const turnOf = useTurnOf()
const job = computed(() => (context === null || props.edit === null ? null : context.thumbs.jobOf(props.picture, props.edit, props.tier)))
const shown = shallowRef<Shown | null>(null)
/** The URL whose picture the browser has loaded. */
const loadedUrl = ref<string | null>(null)
const isSettled = computed(() => shown.value !== null && shown.value.key === job.value?.key && loadedUrl.value === shown.value.url)
const shape = computed(() => (job.value === null ? undefined : { aspectRatio: `${job.value.shape.width} / ${job.value.shape.height}` }))
const turn = computed(() => (shown.value?.isPlain ? turnOf(props.picture).css : ''))
let request: ThumbRequest | null = null

/** Shows something else and lets go of the render before. */
function show(next: Shown | null) {
	const before = shown.value
	shown.value = next
	if (before !== null && !before.isPlain) {
		context?.thumbs.release(before.key)
	}
}

/** Shows how the render of the key ended. */
function settle(key: string, plainUrl: string, outcome: ThumbOutcome) {
	request = null
	if ('url' in outcome) {
		show({ key, url: outcome.url, isPlain: false })
	} else if (outcome.failed === THUMB_FAILURE.DRAW) {
		show({ key, url: plainUrl, isPlain: true })
	} else {
		fail()
	}
}

/** Gives the place to the tile's error state. */
function fail() {
	show(null)
	emit('unloaded')
}

/** Shows the render of the current key, at once when it is kept; the one before stays until then. */
function follow() {
	request?.cancel()
	request = null
	const next = job.value
	if (context === null || next === null || next.key === shown.value?.key) {
		return
	}
	const url = context.thumbs.hold(next.key)
	if (url !== null) {
		show({ key: next.key, url, isPlain: false })
		return
	}
	request = context.thumbs.request(next, props.visible, (outcome) => settle(next.key, next.plainUrl, outcome))
}

/** Reads an edit the cache only states, on screen only. */
function readEdit() {
	if (context !== null && props.edit === null && props.visible && isListingPicture(props.picture)) {
		fireAndLog(context.edits.load(props.picture), 'read the edit of a thumbnail')
	}
}

// Another photo's render never stands in.
watch(() => imageMember(props.picture).fileId, () => show(null))
watch(() => job.value?.key, follow, { immediate: true })
watch(() => props.visible, (visible) => request?.prioritise(visible))
watch([() => props.picture, () => props.edit === null, () => props.visible], readEdit, { immediate: true })
onBeforeUnmount(() => {
	request?.cancel()
	show(null)
})
</script>

<template>
	<span
		class="edited-thumb"
		:style="shape"
		:data-edit-key="shown?.key"
		:data-settled="isSettled">
		<img
			v-if="shown !== null"
			class="edited-thumb__image"
			alt=""
			draggable="false"
			:style="turn === '' ? undefined : { transform: turn }"
			:src="shown.url"
			@load="loadedUrl = shown.url"
			@error="fail">
	</span>
</template>

<style scoped>
.edited-thumb {
	display: block;
	overflow: hidden;
	width: 100%;
	height: 100%;
	background: var(--color-background-dark);
}

.edited-thumb__image {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
	user-select: none;
	-webkit-touch-callout: none;
}
</style>
