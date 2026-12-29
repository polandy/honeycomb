<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { AlbumList, AlbumsDoneTally, AlbumSummary } from '../logic/immich-albums.ts'
import type { ObserveNear } from '../shared/observe-near.ts'

import { computed, onBeforeUnmount } from 'vue'
import NcAppNavigationCaption from '@nextcloud/vue/components/NcAppNavigationCaption'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { doneBadgeText } from '../folders/grid-done-text.ts'
import { albumLine, albumsDoneText, albumsFailedText, completeText } from '../immich/immich-album-text.ts'
import { albumRow } from '../logic/immich-albums.ts'
import { formatCaptureDate, t } from '../shared/l10n.ts'
import { observeNearEnd } from '../shared/observe-near.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	list: AlbumList
	/** Each album's numbers by id, `failed` when it could not be counted. */
	summaries: Readonly<Record<string, AlbumSummary | 'failed'>>
	/** The opened album, null for the library. */
	albumId: string | null
	/** How many albums are done, none while unknown (IMMICH-005.19). */
	tally?: AlbumsDoneTally | null | undefined
	observeNear?: ObserveNear
}>(), { observeNear: observeNearEnd, tally: null })

const emit = defineEmits<{
	open: [albumId: string | null]
	more: []
	retry: []
}>()

const rows = computed(() => props.list.albums.map((album) => {
	const row = albumRow(props.summaries[album.albumId])
	return { album, line: albumLine(row, formatCaptureDate), status: 'done' in row && row.done !== null ? doneBadgeText(row.done.at) : completeText(row) }
}))
const none = computed(() => props.list.started && props.list.albums.length === 0 && props.list.state !== 'failed')

let observed: Element | null = null
let stop: (() => void) | null = null
/** Observes the sentinel below the last album while a further page is left, and stops when it goes (IMMICH-005.5). */
function observeEnd(target: unknown) {
	const next = target instanceof Element ? target : null
	if (next === observed) {
		return
	}
	stop?.()
	observed = next
	stop = next === null ? null : props.observeNear(next, null, () => emit('more'))
}
onBeforeUnmount(() => stop?.())
</script>

<template>
	<NcAppNavigationCaption :name="t('honeycomb', 'Albums')" />
	<li v-if="!none" class="immich-albums__note immich-albums__tally">
		{{ props.tally === null ? '' : albumsDoneText(props.tally.done, props.tally.albums) }}
	</li>
	<li>
		<ul class="immich-albums">
			<li>
				<button
					type="button"
					class="immich-albums__item"
					:aria-pressed="props.albumId === null"
					v-bind="tip(t('honeycomb', 'Library'))"
					@click="emit('open', null)">
					<AppIcon name="folder" />
					<span class="immich-albums__text">
						<span class="immich-albums__name">{{ t('honeycomb', 'Library') }}</span>
						<span class="immich-albums__line">{{ t('honeycomb', 'All phone uploads') }}</span>
					</span>
				</button>
			</li>
			<li v-for="row in rows" :key="row.album.albumId">
				<button
					type="button"
					class="immich-albums__item"
					:aria-pressed="props.albumId === row.album.albumId"
					v-bind="tip(row.album.name)"
					@click="emit('open', row.album.albumId)">
					<AppIcon name="folder" />
					<span class="immich-albums__text">
						<span class="immich-albums__title">
							<span class="immich-albums__name">{{ row.album.name }}</span>
							<span v-if="row.album.shared" class="immich-albums__pill immich-albums__pill--shared">{{ t('honeycomb', 'Shared') }}</span>
							<span v-if="row.status !== null" class="immich-albums__pill immich-albums__pill--complete">{{ row.status }}</span>
						</span>
						<span class="immich-albums__line">{{ row.line }}</span>
					</span>
				</button>
			</li>
			<li v-if="props.list.nextCursor !== null" :ref="observeEnd" class="immich-albums__end" />
		</ul>
	</li>
	<li v-if="props.list.state === 'failed'" class="immich-albums__note" role="alert">
		{{ albumsFailedText(props.list.failure) }}
		<NcButton v-bind="tip(t('honeycomb', 'Try again'))" @click="emit('retry')">
			{{ t('honeycomb', 'Try again') }}
		</NcButton>
	</li>
	<li v-else-if="none" class="immich-albums__note">
		{{ t('honeycomb', 'No albums.') }}
	</li>
</template>

<style scoped>
.immich-albums {
	list-style: none;
	margin: 0;
	padding: 0;
}

.immich-albums__item {
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 4px 8px;
	border: none;
	border-radius: var(--border-radius-element, var(--border-radius-large));
	background: transparent;
	color: var(--color-main-text);
	text-align: start;
	cursor: pointer;
}

.immich-albums__item:hover,
.immich-albums__item:focus-visible {
	background: var(--color-background-hover);
}

.immich-albums__item[aria-pressed="true"] {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}

.immich-albums__item .app-icon {
	flex-shrink: 0;
}

.immich-albums__text {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.immich-albums__title {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
}

.immich-albums__name,
.immich-albums__line {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.immich-albums__line {
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small, 13px);
}

.immich-albums__pill {
	flex-shrink: 0;
	padding: 0 6px;
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
	font-size: var(--font-size-small, 13px);
}

.immich-albums__pill--complete {
	background: var(--color-success);
	color: var(--color-success-text);
}

.immich-albums__end {
	height: 1px;
}

.immich-albums__note {
	padding: 4px 8px;
	color: var(--color-text-maxcontrast);
}

/* The line keeps its height while the count is unknown, so the rows never move. */
.immich-albums__tally {
	min-height: calc(1lh + 8px);
}
</style>
