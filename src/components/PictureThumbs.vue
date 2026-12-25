<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { reactive } from 'vue'
import FileKindChip from './FileKindChip.vue'
import PreviewFallback from './PreviewFallback.vue'
import SmallPicture from './SmallPicture.vue'
import { useThumbEdits } from '../edit/thumb-edits.ts'
import { imageMember, smallSource } from '../logic/image-tiers.ts'
import { badgeExtension, fileKind } from '../logic/pair-badge.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	pictures: readonly Picture<ListingEntry>[]
	/** What a tap does, e.g. "Rescue". */
	action: string
	/** The tile's frame: neutral for pictures that go, primary for pictures that stay. */
	tone: 'error' | 'primary'
	imageUrl: ImageUrlFor
	/** A second line under the name. */
	caption?: (picture: Picture<ListingEntry>) => string
	/** Shows the file marker: a RAW the summary will trash, or one it keeps (GRID-001.37). */
	marker?: 'queued' | 'kept' | null
}>(), { caption: () => '', marker: null })

const emit = defineEmits<{
	tap: [picture: Picture<ListingEntry>]
}>()

const thumbOf = useThumbEdits()
/** What ends the name of an edited photo's tile. */
const editedSuffix = t('honeycomb', ', edited')

/** The sources whose image failed to load; their tile shows the fallback (DELETE-002.50). */
const failed = reactive(new Set<string>())
</script>

<template>
	<ul class="picture-thumbs">
		<li v-for="picture in props.pictures" :key="imageMember(picture).fileId">
			<button
				type="button"
				class="picture-thumbs__tile"
				:class="`picture-thumbs__tile--${props.tone}`"
				v-bind="tip(`${props.action}: ${picture.baseName}`)"
				@click="emit('tap', picture)">
				<PreviewFallback
					v-if="failed.has(smallSource(imageMember(picture), props.imageUrl))"
					class="picture-thumbs__fallback"
					aria-hidden="true"
					:type="badgeExtension(imageMember(picture))" />
				<SmallPicture
					v-else
					class="picture-thumbs__image"
					loading="lazy"
					:src="smallSource(imageMember(picture), props.imageUrl)"
					:thumb="thumbOf(picture)"
					aria-hidden="true"
					@error="failed.add(smallSource(imageMember(picture), props.imageUrl))" />
				<FileKindChip
					v-if="props.marker !== null"
					class="picture-thumbs__kind"
					:kind="fileKind(picture, props.marker === 'kept')"
					:queued="props.marker === 'queued'" />
				<span class="picture-thumbs__name">{{ picture.baseName }}</span>
				<span v-if="props.caption(picture)" class="picture-thumbs__caption">{{ props.caption(picture) }}</span>
				<span class="picture-thumbs__action">{{ props.action }}</span>
				<span v-if="thumbOf(picture) !== null" class="hidden-visually">{{ editedSuffix }}</span>
			</button>
		</li>
	</ul>
</template>

<style scoped>
.picture-thumbs {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0;
	padding: 0;
	list-style: none;
}

.picture-thumbs__tile {
	display: flex;
	flex-direction: column;
	width: 100%;
	min-height: 44px;
	margin: 0;
	padding: calc(var(--default-grid-baseline) * 1);
	border: 2px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	text-align: start;
}

/* Focus keeps the frame: the browser's outline marks it, so no tile turns black. */
.picture-thumbs__tile--error:focus,
.picture-thumbs__tile--error:hover {
	border-color: var(--color-border-maxcontrast);
}

/* Nextcloud's own button hover is the light primary, on which the grey caption and the blue action fall below 4.5:1. */
.picture-thumbs__tile:hover,
.picture-thumbs__tile:focus {
	background: var(--color-background-hover);
}

.picture-thumbs__tile--primary {
	border-color: var(--color-primary-element);
}

.picture-thumbs__image,
.picture-thumbs__fallback {
	width: 100%;
	aspect-ratio: 1;
	object-fit: cover;
}

.picture-thumbs__kind {
	align-self: flex-start;
}

.picture-thumbs__name {
	font-weight: bold;
	overflow-wrap: anywhere;
}

.picture-thumbs__caption {
	color: var(--color-text-maxcontrast);
}

.picture-thumbs__action {
	align-self: flex-start;
	margin-top: calc(var(--default-grid-baseline) * 1);
	color: var(--color-primary-element);
	font-weight: bold;
}
</style>
