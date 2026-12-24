<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'

import { computed } from 'vue'
import EditedPicture from './EditedPicture.vue'
import { imageMember, loupeSources } from '../logic/image-tiers.ts'
import { fitSize } from '../logic/loupe-zoom.ts'
import { useTurnOf } from '../shared/turn-context.ts'
import { useShownEdits } from './shown-edits.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	/** The room the photo has. */
	size: Size
	imageUrl: ImageUrlFor
}>()

const turnOf = useTurnOf()
const edits = useShownEdits(() => [props.picture])
const edited = computed(() => edits.of(props.picture))
const turn = computed(() => edited.value?.turn ?? turnOf(props.picture))
/** The room, or the photo's own box in it, before the turn. */
const box = computed(() => {
	const frame = edited.value?.frame ?? null
	const { width, height } = frame === null ? props.size : fitSize(turn.value.swapsAxes ? frame.height / frame.width : frame.width / frame.height, props.size)
	const [across, down] = turn.value.swapsAxes ? [height, width] : [width, height]
	return { width: `${across}px`, height: `${down}px`, transform: turn.value.css || undefined }
})
</script>

<template>
	<EditedPicture
		v-if="edited !== null && edited.edit !== null"
		:picture="props.picture"
		:edit="edited.edit"
		:name="props.picture.baseName"
		:current="false"
		:style="box"
		@undrawn="edits.giveUp" />
	<img
		v-else-if="edited === null"
		class="edit-preview"
		:src="loupeSources(imageMember(props.picture), props.imageUrl).preview"
		:alt="props.picture.baseName"
		draggable="false"
		:style="box">
</template>

<style scoped>
.edit-preview {
	flex: none;
	max-width: none;
	object-fit: contain;
}
</style>
