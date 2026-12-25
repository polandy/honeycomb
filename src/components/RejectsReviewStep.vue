<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RejectPicture } from '../logic/library-rejects.ts'
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import SmallPicture from './SmallPicture.vue'
import { imageUrl } from '../api/index.ts'
import { useCachedThumbs } from '../edit/thumb-edits.ts'
import { smallSource } from '../logic/image-tiers.ts'
import { pictureKey } from '../logic/library-rejects.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: LibraryRejectsFlow
}>()

/** The listing carries no mtime, so the thumbnail's URL revalidates instead of being immutable. */
const UNKNOWN_MTIME = 0

const thumbOf = useCachedThumbs(() => props.flow.choice.value.chosen.flatMap(({ path, pictures }) => pictures.map((picture) => ({ fileId: pictureKey(picture), etag: picture.members[0]?.etag ?? '', folder: path, sidecarIds: picture.sidecars.map(({ fileId }) => fileId) }))))

/**
 *
 */
function nameOf(picture: RejectPicture): string {
	return picture.members[0]?.name ?? ''
}

/** The picture's name, which says when it is edited. */
function labelOf(picture: RejectPicture): string {
	return thumbOf(pictureKey(picture)) === null ? nameOf(picture) : t('honeycomb', '{name}, edited', { name: nameOf(picture) }, undefined, PLAIN_TEXT)
}

/**
 *
 */
function rescued(picture: RejectPicture): boolean {
	return props.flow.rescued.value.has(pictureKey(picture))
}

/**
 *
 */
function toggle(picture: RejectPicture): void {
	fireAndLog(props.flow.toggleRescue(picture), 'Could not rescue the photo')
}
</script>

<template>
	<div class="rejects-review">
		<h3>{{ t('honeycomb', 'Review the rejected photos') }}</h3>
		<p class="rejects-review__hint">
			{{ t('honeycomb', 'Tap a photo to rescue it: it stays and loses its reject.') }}
		</p>
		<section v-for="folder in props.flow.choice.value.chosen" :key="folder.fileId" class="rejects-review__folder">
			<h4>{{ folder.path.slice(1) }} ({{ formatNumber(folder.pictures.length) }})</h4>
			<div class="rejects-review__grid">
				<button
					v-for="picture in folder.pictures"
					:key="pictureKey(picture)"
					type="button"
					class="rejects-review__picture"
					:class="{ 'rejects-review__picture--rescued': rescued(picture) }"
					:aria-label="labelOf(picture)"
					:aria-pressed="rescued(picture) ? 'true' : 'false'"
					v-bind="blockedTip(labelOf(picture), props.flow.saving.value ? t('honeycomb', 'Still saving') : null)"
					@click="toggle(picture)">
					<SmallPicture
						class="rejects-review__thumb"
						loading="lazy"
						:src="smallSource({ fileId: pictureKey(picture), mtime: UNKNOWN_MTIME }, imageUrl)"
						:thumb="thumbOf(pictureKey(picture))" />
					<span v-if="rescued(picture)" class="rejects-review__badge">{{ t('honeycomb', 'Rescued') }}</span>
				</button>
			</div>
		</section>
	</div>
</template>

<style scoped>
.rejects-review__hint {
	color: var(--color-text-maxcontrast);
}

.rejects-review__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
	gap: var(--default-grid-baseline);
}

.rejects-review__picture {
	position: relative;
	aspect-ratio: 1;
	margin: 0;
	padding: 0;
	overflow: hidden;
	border: 2px solid var(--color-error);
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.rejects-review__thumb {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.rejects-review__picture--rescued {
	border-color: var(--color-success);
}

.rejects-review__picture--rescued .rejects-review__thumb {
	opacity: 0.5;
}

.rejects-review__badge {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	padding: 2px;
	background: var(--color-success);
	color: var(--color-success-text);
	font-size: var(--font-size-small, 13px);
}
</style>
