<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeFolderEnd, LoupeResults } from '../loupe/photo-loupe-props.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import FlagSplitBar from './FlagSplitBar.vue'
import FolderEndDone from './FolderEndDone.vue'
import { formatNumber, n, t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	end?: LoupeFolderEnd | null
	/** The search whose results end here, in place of a folder (SEARCH-003.16). */
	results?: LoupeResults | null
	/** How many results the loupe pages through. */
	count?: number
}>(), { end: null, results: null, count: 0 })

const emit = defineEmits<{
	previous: []
	next: []
	grid: []
	markDone: []
	markDoneNext: []
	reopen: []
}>()
</script>

<template>
	<div class="loupe-end-card" role="status">
		<p v-if="props.results !== null" class="loupe-end-card__text">
			<template v-if="props.results.running">
				<b>{{ t('honeycomb', 'Last match so far.') }}</b>
				{{ t('honeycomb', 'The search is still running; new matches are added here.') }}
			</template>
			<template v-else>
				<b>{{ t('honeycomb', 'End of the results.') }}</b>
				{{ n('honeycomb', '{count} photo for “{query}”.', '{count} photos for “{query}”.', props.count, { count: formatNumber(props.count), query: props.results.query }) }}
			</template>
		</p>
		<p v-else-if="props.end !== null" class="loupe-end-card__text">
			<b v-if="props.end.folders">{{ n('honeycomb', 'End of %n folder.', 'End of %n folders.', props.end.folders) }}</b>
			<template v-else-if="props.end.next !== null">
				<b>{{ t('honeycomb', 'End of {folder}.', { folder: props.end.folder }) }}</b>
				{{ props.end.flags ? '' : t('honeycomb', '{decided} of {total} decided.', { decided: formatNumber(props.end.decided), total: formatNumber(props.end.total) }) }}
			</template>
			<b v-else>{{ t('honeycomb', 'End of the library.') }}</b>
		</p>
		<FlagSplitBar v-if="props.results === null && props.end?.flags" :counts="props.end.flags" />
		<div v-if="props.results !== null" class="loupe-end-card__actions">
			<NcButton variant="primary" @click="emit('grid')">
				{{ t('honeycomb', 'Back to the results') }}
			</NcButton>
		</div>
		<div v-else-if="props.end?.folders" class="loupe-end-card__actions">
			<NcButton variant="primary" @click="emit('grid')">
				{{ t('honeycomb', 'Back to the grid') }}
			</NcButton>
		</div>
		<div v-else-if="props.end !== null" class="loupe-end-card__actions">
			<FolderEndDone
				v-if="props.end.offer"
				:offer="props.end.offer"
				:busy="props.end.busy ?? false"
				:next="props.end.next !== null"
				@markDone="emit('markDone')"
				@markDoneNext="emit('markDoneNext')"
				@reopen="emit('reopen')" />
			<NcButton
				v-if="props.end.previous !== null"
				@click="emit('previous')">
				{{ t('honeycomb', 'Previous folder: {folder} ‹', { folder: props.end.previous }) }}
			</NcButton>
			<NcButton
				v-if="props.end.next !== null"
				:variant="props.end.offer && props.end.offer.state !== 'done' ? 'secondary' : 'primary'"
				@click="emit('next')">
				{{ t('honeycomb', 'Next folder: {folder} ›', { folder: props.end.next }) }}
			</NcButton>
			<NcButton @click="emit('grid')">
				{{ t('honeycomb', 'Back to the grid') }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped>
.loupe-end-card {
	position: absolute;
	/* Centred over the photo, clear of the filmstrip and the action bar. */
	inset: 0 calc(var(--default-grid-baseline) * 5);
	margin: auto;
	max-width: 460px;
	height: fit-content;
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 4);
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-large);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	box-shadow: 0 10px 30px var(--color-box-shadow);
	z-index: 2;
}

.loupe-end-card__text {
	margin: 0 0 calc(var(--default-grid-baseline) * 2);
}

.loupe-end-card__actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
}

/* On a phone the buttons stack at touch size, so the card stays within the screen. */
@media (max-width: 599px) {
	.loupe-end-card__actions {
		--default-clickable-area: 44px;
	}

	.loupe-end-card__actions > :deep(button) {
		flex: 1 1 100%;
	}
}
</style>
