<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { AlbumSummary, ImmichAlbum } from '../logic/immich-albums.ts'
import type { ObserveNear } from '../shared/observe-near.ts'

import { computed, onBeforeUnmount, onMounted, useId, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import BusyButton from './BusyButton.vue'
import FolderCover from './FolderCover.vue'
import { imageUrl, immichImageUrl } from '../api/index.ts'
import { photosText, undecidedText } from '../folders/folders-text.ts'
import { albumDoneText } from '../immich/immich-album-text.ts'
import { percent } from '../logic/folder-row.ts'
import { albumRow } from '../logic/immich-albums.ts'
import { formatCaptureDate, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { observeNearEnd } from '../shared/observe-near.ts'

const props = withDefaults(defineProps<{
	connectionId: string
	album: ImmichAlbum
	/** The album's numbers, `failed` when it could not be counted, none while it is not asked. */
	summary: AlbumSummary | 'failed' | undefined
	/** Whether the album's *Mark done* write runs. */
	busy?: boolean
	/** Whether this row holds the one filled button of the list. */
	lead?: boolean
	observeNear?: ObserveNear
}>(), { observeNear: observeNearEnd })

const emit = defineEmits<{
	cull: []
	markDone: []
	reopen: []
	retry: []
	/** The row came near the view: its numbers are due (IMMICH-005.37). */
	near: []
}>()

const row = computed(() => albumRow(props.summary))
const name = computed(() => props.album.name)
const cover = computed(() => (props.album.coverAssetId === null ? null : immichImageUrl(props.connectionId, props.album.coverAssetId, 'thumbnail', '')))
const nameId = useId()
const card = useTemplateRef<HTMLElement>('card')
const counted = computed(() => (row.value.kind === 'counted' ? row.value : null))
const open = computed(() => (counted.value?.done ?? null) === null)
const split = computed(() => {
	const each = counted.value
	const summary = props.summary
	if (each === null || summary === undefined || summary === 'failed') {
		return []
	}
	return ([['picked', summary.picked], ['undecided', summary.undecided], ['rejected', summary.rejected]] as const)
		.map(([kind, count]) => ({ kind, width: `${percent(count, each.count)}%` }))
})
const cullable = computed(() => open.value && (counted.value?.undecided ?? 0) > 0)
const cullableNew = computed(() => !open.value && (counted.value?.added ?? 0) > 0)
const buttonVariant = computed(() => (props.lead ? 'primary' : 'secondary'))
const markVariant = computed(() => (cullable.value ? 'tertiary' : buttonVariant.value))

let stop: (() => void) | null = null
let asked = false
/** Asks for the numbers once, then stops watching. */
function near() {
	if (asked) {
		return
	}
	asked = true
	stop?.()
	emit('near')
}
onMounted(() => {
	if (props.summary === undefined && card.value !== null) {
		stop = props.observeNear(card.value, null, near)
		if (asked) {
			stop()
		}
	}
})
onBeforeUnmount(() => stop?.())
</script>

<template>
	<article
		ref="card"
		class="folder-row"
		:class="{ 'folder-row--done': !open }"
		:aria-labelledby="nameId">
		<FolderCover
			class="folder-row__cover"
			:previews="[]"
			:src="cover"
			:done="!open"
			:imageUrl="imageUrl" />
		<div class="folder-row__head">
			<span :id="nameId" class="folder-row__name" translate="no">{{ name }}</span>
			<span v-if="props.album.shared" class="folder-row__parent">{{ t('honeycomb', 'Shared') }}</span>
		</div>
		<div class="folder-row__counts">
			<template v-if="counted !== null">
				<span>{{ photosText(counted.count) }}</span>
				<span v-if="open && counted.undecided > 0">{{ undecidedText(counted.undecided) }}</span>
				<span>{{ formatCaptureDate(counted.newestAt) }}</span>
			</template>
			<span v-else-if="row.kind === 'counting'">{{ t('honeycomb', 'Counting…') }}</span>
			<span v-else-if="row.kind === 'empty'">{{ t('honeycomb', 'Empty') }}</span>
			<span v-else>{{ t('honeycomb', 'Could not count') }}</span>
		</div>
		<div v-if="counted !== null" class="folder-row__meta">
			<div class="folder-row__split" role="img" :aria-label="photosText(counted.count)">
				<span
					v-for="part in split"
					:key="part.kind"
					:class="`folder-row__split-${part.kind}`"
					:style="{ width: part.width }" />
			</div>
			<p class="folder-row__state">
				<template v-if="counted.done !== null">
					<span v-if="counted.added > 0" class="folder-row__badge">{{ n('honeycomb', '{count} new', '{count} new', counted.added, { count: formatNumber(counted.added) }) }}</span>
					<span class="folder-row__badge">{{ albumDoneText(counted.done.at) }}</span>
				</template>
				<span v-else-if="counted.complete">{{ t('honeycomb', 'Complete') }}</span>
			</p>
		</div>
		<div class="folder-row__actions">
			<BusyButton
				v-if="counted !== null && open"
				class="folder-row__mark-done"
				:variant="markVariant"
				:busy="props.busy"
				:busyLabel="t('honeycomb', 'Marking…')"
				:aria-label="t('honeycomb', 'Mark done: {name}', { name }, undefined, PLAIN_TEXT)"
				@click="emit('markDone')">
				{{ t('honeycomb', 'Mark done') }}
			</BusyButton>
			<NcButton
				v-if="cullable"
				class="folder-row__cull"
				:variant="buttonVariant"
				:aria-label="t('honeycomb', 'Cull {name}', { name }, undefined, PLAIN_TEXT)"
				@click="emit('cull')">
				{{ t('honeycomb', 'Cull') }}
			</NcButton>
			<NcButton
				v-if="counted !== null && !open"
				class="folder-row__reopen"
				variant="tertiary"
				:aria-label="t('honeycomb', 'Reopen {name}', { name }, undefined, PLAIN_TEXT)"
				@click="emit('reopen')">
				{{ t('honeycomb', 'Reopen') }}
			</NcButton>
			<NcButton
				v-if="cullableNew"
				class="folder-row__cull-new"
				:variant="buttonVariant"
				:aria-label="t('honeycomb', 'Cull new in {name}', { name }, undefined, PLAIN_TEXT)"
				@click="emit('cull')">
				{{ t('honeycomb', 'Cull new') }}
			</NcButton>
			<NcButton
				v-if="row.kind === 'failed'"
				class="folder-row__retry"
				@click="emit('retry')">
				{{ t('honeycomb', 'Try again') }}
			</NcButton>
		</div>
	</article>
</template>

<style scoped src="./folder-row.css" />

<style scoped src="./folder-split.css" />
