<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Decision } from '../logic/decision.ts'
import type { LoupeCounter } from '../logic/immich-paging.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ShownImage } from '../loupe/shown-images.ts'

import { computed } from 'vue'
import InfoOverlay from './InfoOverlay.vue'
import { useEditContext } from '../edit/edit-context.ts'
import { imageHistogram } from '../edit/image-histogram.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { infoLines } from '../logic/info-overlay/lines.ts'
import { isVideoEntry } from '../logic/video.ts'
import { UNKNOWN_PLACE } from '../loupe/info-overlay-text.ts'
import { INFO_HISTOGRAM, INFO_OFF } from '../loupe/use-info-overlay.ts'

const props = defineProps<{
	pictures: readonly Picture<SourceEntry>[]
	index: number
	/** The shown photo's image, null while it loads. */
	image: ShownImage | null
	decision: Decision
	/** The place in an Immich listing; null where the pictures are all there are. */
	counter: LoupeCounter | null
}>()

const context = useEditContext()
const picture = computed(() => props.pictures[props.index]!)
const member = computed(() => imageMember(picture.value))
const wanted = computed(() => context?.infoOverlay.state.value ?? INFO_OFF)
/** The counted image, null while there is none to count or its pixels cannot be read. */
const counted = computed(() => (wanted.value === INFO_HISTOGRAM && props.image !== null ? imageHistogram(props.image.element) : null))
/** A video has no histogram (ADR 0125), nor has a picture the browser may not read. */
const state = computed(() => (wanted.value === INFO_HISTOGRAM && (isVideoEntry(member.value) || (props.image !== null && counted.value === null)) ? INFO_OFF : wanted.value))
const lines = computed(() => infoLines({
	index: props.counter === null ? props.index + 1 : props.counter.position ?? UNKNOWN_PLACE,
	total: props.counter?.total ?? props.pictures.length,
	edited: context?.edits.isEdited(picture.value) === true,
	name: picture.value.baseName,
	captureTime: member.value.captureTime,
	flag: props.decision.flag,
	rating: props.decision.rating,
}))
</script>

<template>
	<InfoOverlay
		class="loupe-info-overlay"
		:state="state"
		:histogram="counted"
		:lines="lines" />
</template>

<style scoped>
/* In landscape the title row floats over the stage, unless it is pinned. */
@media (orientation: landscape) {
	.loupe-info-overlay {
		--info-overlay-start: var(--photo-loupe-rail, 0px);
	}

	:global(.photo-loupe__top:not(.photo-loupe__top--pinned) ~ .photo-loupe__main .loupe-info-overlay) {
		--info-overlay-top: calc(var(--default-clickable-area) + 2 * var(--default-grid-baseline));
	}
}
</style>
