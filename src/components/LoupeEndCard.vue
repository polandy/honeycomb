<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeFolderEnd, LoupeResults } from '../loupe/photo-loupe-props.ts'

import { computed, onMounted, useId, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EndCardActions from './EndCardActions.vue'
import EndCardSummary from './EndCardSummary.vue'
import { MARK, noOpenFolderText, parentPath } from '../loupe/end-card-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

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
	back: []
	show: [index: number]
	markDone: []
	markDoneNext: []
	reopen: []
}>()

const titleId = useId()
const card = useTemplateRef<HTMLElement>('card')
/** The card's title: the folder, the library's end or the folder set. */
const title = computed(() => {
	const end = props.end!
	if (end.folders) {
		return n('honeycomb', 'End of %n folder.', 'End of %n folders.', end.folders)
	}
	return end.next === null && !end.restDone ? t('honeycomb', 'End of the library.') : t('honeycomb', 'End of {folder}.', { folder: end.folder })
})
const path = computed(() => parentPath(props.end?.path ?? ''))
const doneLine = computed(() => (props.end?.offer?.state === 'done' ? props.end.offer.doneLine : null))

// The card takes the focus, not a button, so Space never presses one (BROWSE-003.24).
onMounted(() => card.value!.focus())
</script>

<template>
	<div class="loupe-end-scrim">
		<section
			ref="card"
			class="loupe-end-card"
			role="dialog"
			:aria-labelledby="titleId"
			tabindex="-1"
			@keydown.space.self.prevent>
			<template v-if="props.results !== null">
				<p :id="titleId" class="loupe-end-card__text">
					<template v-if="props.results.running">
						<b>{{ t('honeycomb', 'Last match so far.') }}</b>
						{{ t('honeycomb', 'The search is still running; new matches are added here.') }}
					</template>
					<template v-else>
						<b>{{ t('honeycomb', 'End of the results.') }}</b>
						{{ n('honeycomb', '{count} photo for “{query}”.', '{count} photos for “{query}”.', props.count, { count: formatNumber(props.count), query: props.results.query }) }}
					</template>
				</p>
				<div class="loupe-end-card__results">
					<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Back to the results'), keyCap('grid'))" @click="emit('grid')">
						{{ t('honeycomb', 'Back to the results') }}
					</NcButton>
				</div>
			</template>
			<template v-else-if="props.end !== null">
				<div class="loupe-end-card__head">
					<p class="loupe-end-card__path" :title="props.end.path">
						{{ props.end.folders ? t('honeycomb', 'Folder set') : path }}
					</p>
					<h3 :id="titleId" class="loupe-end-card__title" :title="props.end.folder">
						{{ title }}
					</h3>
					<p v-if="props.end.next === null && !props.end.folders" class="loupe-end-card__path">
						{{ props.end.restDone ? noOpenFolderText() : props.end.folder }}
					</p>
					<p v-if="doneLine !== null" class="loupe-end-card__done">
						{{ `${MARK.clear} ${doneLine}` }}
					</p>
				</div>
				<EndCardSummary :end="props.end" :count="props.count" @show="emit('show', $event)" />
				<EndCardActions
					:end="props.end"
					@previous="emit('previous')"
					@next="emit('next')"
					@grid="emit('grid')"
					@back="emit('back')"
					@markDone="emit('markDone')"
					@markDoneNext="emit('markDoneNext')"
					@reopen="emit('reopen')" />
			</template>
		</section>
	</div>
</template>

<style scoped>
/* Over the photo, clear of the bar; the card sits at the bottom, so a wrapping title grows it upwards (BROWSE-003.20). */
.loupe-end-scrim {
	position: absolute;
	inset: 0 0 calc(var(--photo-loupe-bar, 0px) + var(--photo-loupe-strip, 0px));
	z-index: 2;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	place-items: end center;
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	overflow: auto;
	background-color: rgba(0, 0, 0, 0.72);
}

.loupe-end-card {
	display: flex;
	flex-direction: column;
	gap: calc(3 * var(--default-grid-baseline));
	box-sizing: border-box;
	width: min(440px, 100%);
	padding: calc(4 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-large);
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	box-shadow: 0 10px 30px var(--color-box-shadow);
}

.loupe-end-card:focus {
	outline: none;
}

.loupe-end-card__head {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	min-width: 0;
}

.loupe-end-card__path {
	margin: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	font-size: 0.85em;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* Two lines at most, then an ellipsis (BROWSE-003.25). */
.loupe-end-card__title {
	display: -webkit-box;
	margin: 0;
	overflow: hidden;
	font-size: 1.2em;
	line-height: 1.3;
	overflow-wrap: anywhere;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	line-clamp: 2;
}

.loupe-end-card__done {
	margin: 0;
	color: var(--color-success-text);
	font-weight: bold;
}

.loupe-end-card__text {
	margin: 0;
}

.loupe-end-card__results {
	display: flex;
	--default-clickable-area: 44px;
}
</style>
