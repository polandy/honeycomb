<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RawPicture } from '../logic/library-raws.ts'
import type { LibraryRawsFlow } from '../trash/library-raws-flow.ts'

import { computed } from 'vue'
import DeleteStats from './DeleteStats.vue'
import SmallPicture from './SmallPicture.vue'
import { imageUrl } from '../api/index.ts'
import { useCachedThumbs } from '../edit/thumb-edits.ts'
import { smallSource } from '../logic/image-tiers.ts'
import { keepsRaw, rawSummary } from '../logic/library-raws.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'
import { trashBinNote } from '../trash/trash-text.ts'

const props = defineProps<{
	flow: LibraryRawsFlow
}>()

/** The listing carries no mtime, so the thumbnail's URL revalidates instead of being immutable. */
const UNKNOWN_MTIME = 0

const folder = computed(() => props.flow.reviewed.value)
const summary = computed(() => rawSummary(folder.value === null ? [] : [folder.value], props.flow.toggled.value))
const groups = computed(() => {
	const pictures = folder.value?.pictures ?? []
	const toggled = props.flow.toggled.value
	return [
		{ kept: false, title: t('honeycomb', 'RAW will be removed'), pictures: pictures.filter((picture) => !keepsRaw(picture, toggled)) },
		{ kept: true, title: t('honeycomb', 'RAW stays (Keep RAW)'), pictures: pictures.filter((picture) => keepsRaw(picture, toggled)) },
	]
})
const thumbOf = useCachedThumbs(() => (folder.value?.pictures ?? []).map(({ rendered, sidecars }) => ({ fileId: rendered.fileId, etag: rendered.etag, folder: folder.value!.path, sidecarIds: sidecars.map(({ fileId }) => fileId) })))
const stats = computed(() => [
	{ value: formatNumber(summary.value.photos), label: n('honeycomb', 'photo', 'photos', summary.value.photos) },
	{ value: formatNumber(summary.value.files), label: n('honeycomb', 'file', 'files', summary.value.files) },
	{ value: formatFileSize(summary.value.bytes), label: t('honeycomb', 'freed later') },
])

/** The picture's name, which says when it is edited. */
function labelOf({ rendered }: RawPicture): string {
	return thumbOf(rendered.fileId) === null ? rendered.name : t('honeycomb', '{name}, edited', { name: rendered.name }, undefined, PLAIN_TEXT)
}

/** Toggles *Keep RAW* on the picture, which moves it to the other group (DELETE-006.8). */
function toggle(picture: RawPicture): void {
	fireAndLog(props.flow.toggleKeepRaw(picture), 'Could not toggle Keep RAW')
}
</script>

<template>
	<div class="raws-review">
		<DeleteStats :stats="stats" />
		<p class="raws-review__hint">
			{{ t('honeycomb', 'Tap a photo to toggle Keep RAW. The JPEG and its decisions stay; rejected and RAW-only photos are not touched.') }}
		</p>
		<section
			v-for="group in groups"
			:key="String(group.kept)"
			class="raws-review__group"
			:data-kept="group.kept">
			<h4>{{ group.title }} ({{ formatNumber(group.pictures.length) }})</h4>
			<p v-if="group.pictures.length === 0" class="raws-review__hint">
				{{ t('honeycomb', 'None') }}
			</p>
			<div v-else class="raws-review__grid">
				<button
					v-for="picture in group.pictures"
					:key="picture.raw.fileId"
					type="button"
					class="raws-review__picture"
					:class="{ 'raws-review__picture--kept': group.kept }"
					:aria-label="labelOf(picture)"
					:aria-pressed="group.kept ? 'true' : 'false'"
					v-bind="blockedTip(labelOf(picture), props.flow.busy.value ? t('honeycomb', 'Still running') : null)"
					@click="toggle(picture)">
					<SmallPicture
						class="raws-review__thumb"
						loading="lazy"
						:src="smallSource({ fileId: picture.rendered.fileId, mtime: UNKNOWN_MTIME }, imageUrl)"
						:thumb="thumbOf(picture.rendered.fileId)" />
					<span v-if="group.kept" class="raws-review__badge">{{ t('honeycomb', 'Keep RAW') }}</span>
				</button>
			</div>
		</section>
		<p class="raws-review__hint">
			{{ trashBinNote() }}
		</p>
	</div>
</template>

<style scoped>
.raws-review__hint {
	color: var(--color-text-maxcontrast);
}

.raws-review__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
	gap: var(--default-grid-baseline);
}

.raws-review__picture {
	position: relative;
	aspect-ratio: 1;
	margin: 0;
	padding: 0;
	overflow: hidden;
	border: 2px solid var(--color-warning);
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.raws-review__thumb {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.raws-review__picture--kept {
	border-color: var(--color-success);
}

.raws-review__badge {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	padding: 2px;
	background: var(--color-success);
	color: var(--color-success-text);
	font-size: var(--font-size-small, 13px);
}
</style>
