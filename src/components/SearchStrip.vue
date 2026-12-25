<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { UnreadableFolder } from '../api/search.ts'
import type { SearchScope } from '../search/search-flow.ts'
import type { SearchRunState } from '../search/search-run.ts'
import type { SearchStatus } from '../search/search-text.ts'

import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ProgressBar from './ProgressBar.vue'
import { reasonText } from '../search/search-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	scope: SearchScope
	/** The name of the folder selected in the tree, null without one. */
	folder: string | null
	/** Whether the field holds fewer than 2 characters. */
	short: boolean
	/** The run's state and lines (SEARCH-002). */
	status: SearchStatus & { state: SearchRunState }
	unreadable: readonly UnreadableFolder[]
}>()

const emit = defineEmits<{
	'update:scope': [scope: SearchScope]
	/** Stop (SEARCH-002.5). */
	stop: []
	/** *Search the rest* (SEARCH-002.6). */
	rest: []
	/** *Try again* (SEARCH-002.7, .8). */
	retry: []
}>()

const BAR_MAX = 100
const detailsOpen = ref(false)
const hint = computed(() => props.short || props.status.state === 'idle')
const state = computed(() => (hint.value ? 'idle' : props.status.state))
const detailsTitle = computed(() => n('honeycomb', '{count} folder could not be read', '{count} folders could not be read', props.unreadable.length, { count: formatNumber(props.unreadable.length) }))

watch(() => props.status.state, () => (detailsOpen.value = false))

/** *Try again* in Details: tries the folders again and closes the panel. */
function retryFromDetails() {
	detailsOpen.value = false
	emit('retry')
}

const folderLabel = computed(() => (props.folder === null
	? t('honeycomb', 'This folder')
	: t('honeycomb', 'This folder: {name}', { name: props.folder }, undefined, PLAIN_TEXT)))

/** Switches the scope unless it is already chosen. */
function choose(scope: SearchScope) {
	if (scope !== props.scope) {
		emit('update:scope', scope)
	}
}
</script>

<template>
	<div class="search-strip" :data-state="state">
		<div class="search-strip__scope" role="group" :aria-label="t('honeycomb', 'Search in')">
			<button
				type="button"
				class="search-strip__segment"
				:aria-pressed="props.scope === 'library'"
				v-bind="tip(t('honeycomb', 'Library'))"
				@click="choose('library')">
				{{ t('honeycomb', 'Library') }}
			</button>
			<button
				type="button"
				class="search-strip__segment"
				:aria-pressed="props.scope === 'folder'"
				:aria-label="folderLabel"
				v-bind="blockedTip(folderLabel, props.folder === null ? t('honeycomb', 'Select a folder in the tree first') : null)"
				@click="choose('folder')">
				{{ t('honeycomb', 'This folder') }}
			</button>
		</div>
		<span v-if="hint" class="search-strip__text">
			{{ props.short ? t('honeycomb', 'Type at least 2 characters') : t('honeycomb', 'Finds folders by name and photos by file name') }}
		</span>
		<div v-else class="search-strip__status">
			<span class="search-strip__first">{{ props.status.first }}</span>
			<ProgressBar
				class="search-strip__bar"
				size="full"
				:label="t('honeycomb', 'Search progress')"
				:value="props.status.percent"
				:max="BAR_MAX"
				:valueText="props.status.first" />
			<span class="search-strip__second">{{ props.status.second }}</span>
		</div>
		<template v-if="!hint">
			<NcButton
				v-if="state === 'running'"
				class="search-strip__action"
				size="small"
				v-bind="tip(t('honeycomb', 'Stop the search'), t('honeycomb', 'Esc'))"
				@click="emit('stop')">
				{{ t('honeycomb', 'Stop') }}
			</NcButton>
			<NcButton
				v-if="state === 'stopped'"
				class="search-strip__action"
				size="small"
				v-bind="tip(t('honeycomb', 'Search the rest'))"
				@click="emit('rest')">
				{{ t('honeycomb', 'Search the rest') }}
			</NcButton>
			<NcButton
				v-if="state === 'partial'"
				class="search-strip__action"
				size="small"
				:aria-expanded="String(detailsOpen)"
				v-bind="tip(t('honeycomb', 'Details'))"
				@click="detailsOpen = !detailsOpen">
				{{ t('honeycomb', 'Details') }}
			</NcButton>
			<NcButton
				v-if="state === 'partial' || state === 'failed'"
				class="search-strip__action"
				size="small"
				v-bind="tip(t('honeycomb', 'Try again'))"
				@click="emit('retry')">
				{{ t('honeycomb', 'Try again') }}
			</NcButton>
		</template>
		<section v-if="detailsOpen && state === 'partial'" class="search-strip__details" :aria-label="detailsTitle">
			<h3>{{ detailsTitle }}</h3>
			<ul>
				<li v-for="entry in props.unreadable" :key="entry.path">
					{{ entry.path }} <span class="search-strip__reason">{{ reasonText(entry.reason) }}</span>
				</li>
			</ul>
			<p>{{ n('honeycomb', 'Every other folder was searched. Try again searches only this one.', 'Every other folder was searched. Try again searches only these {count}.', props.unreadable.length, { count: formatNumber(props.unreadable.length) }) }}</p>
			<div class="search-strip__details-actions">
				<NcButton
					class="search-strip__retry"
					size="small"
					variant="primary"
					v-bind="tip(t('honeycomb', 'Try again'))"
					@click="retryFromDetails">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
				<NcButton
					class="search-strip__close"
					size="small"
					v-bind="tip(t('honeycomb', 'Close'))"
					@click="detailsOpen = false">
					{{ t('honeycomb', 'Close') }}
				</NcButton>
			</div>
		</section>
	</div>
</template>

<style scoped>
.search-strip {
	position: relative;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	box-sizing: border-box;
	/* A fixed height, so the grid below never moves while the lines change (SEARCH-002.12). */
	height: 58px;
	padding: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	border-bottom: 1px solid var(--color-border);
}

.search-strip__status {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.search-strip__first,
.search-strip__second {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.search-strip__first {
	font-size: 13px;
	font-weight: 500;
	font-variant-numeric: tabular-nums;
}

.search-strip__second {
	height: 16px;
	color: var(--color-text-maxcontrast);
	font: 11.5px/16px var(--font-face-monospace, monospace);
}

.search-strip__bar {
	min-width: 0;
	height: 4px;
}

.search-strip__bar :deep(.progress-bar__done) {
	transition: width 0.12s linear;
}

.search-strip[data-state="done"] .search-strip__bar :deep(.progress-bar__done) {
	background: var(--color-element-success, var(--color-success));
}

.search-strip[data-state="partial"] .search-strip__bar :deep(.progress-bar__done),
.search-strip[data-state="stopped"] .search-strip__bar :deep(.progress-bar__done) {
	background: var(--color-element-warning, var(--color-warning));
}

.search-strip[data-state="partial"] .search-strip__second {
	color: var(--color-warning-text, var(--color-text-maxcontrast));
}

.search-strip[data-state="failed"] .search-strip__bar :deep(.progress-bar__done) {
	background: var(--color-element-error, var(--color-error));
}

.search-strip__action {
	flex: none;
}

.search-strip__details {
	position: absolute;
	z-index: 10;
	top: 100%;
	inset-inline-end: calc(2 * var(--default-grid-baseline));
	width: min(380px, calc(100% - 4 * var(--default-grid-baseline)));
	box-sizing: border-box;
	padding: calc(3 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	box-shadow: 0 2px 8px var(--color-box-shadow);
}

.search-strip__details h3 {
	margin: 0 0 var(--default-grid-baseline);
	font-size: 14px;
}

.search-strip__details ul {
	margin: 0;
	padding: 0;
	list-style: none;
}

.search-strip__details li {
	padding: var(--default-grid-baseline) 0;
	font-family: var(--font-face-monospace, monospace);
	font-size: 12px;
	overflow-wrap: anywhere;
}

.search-strip__reason {
	display: block;
	color: var(--color-text-maxcontrast);
	font-family: var(--font-face);
}

.search-strip__details p {
	margin: var(--default-grid-baseline) 0;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}

.search-strip__details-actions {
	display: flex;
	gap: calc(2 * var(--default-grid-baseline));
}

.search-strip__scope {
	display: inline-flex;
	flex: none;
	overflow: hidden;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element);
}

.search-strip__segment {
	min-height: 28px;
	margin: 0;
	padding: 0 calc(3 * var(--default-grid-baseline));
	border: none;
	border-radius: 0;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 13px;
	white-space: nowrap;
	cursor: pointer;
}

.search-strip__segment + .search-strip__segment {
	border-inline-start: 1px solid var(--color-border-maxcontrast);
}

.search-strip__segment[aria-pressed="true"] {
	background: var(--color-primary-element-light);
	box-shadow: inset 0 0 0 2px var(--color-primary-element);
	font-weight: 600;
}

.search-strip__segment:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.search-strip__text {
	min-width: 0;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}

@media (pointer: coarse) {
	.search-strip__segment {
		min-height: var(--default-clickable-area);
	}
}

/* On a phone the lines take a row of their own below the scope and the buttons (SEARCH-002.12). */
@media (max-width: 599px) {
	.search-strip {
		align-content: flex-start;
		height: 98px;
	}

	.search-strip__scope {
		flex: 1 1 auto;
	}

	.search-strip__segment {
		flex: 1;
		padding-inline: calc(2 * var(--default-grid-baseline));
	}

	.search-strip__status,
	.search-strip__text {
		flex-basis: 100%;
		order: 3;
	}
}

@media (prefers-reduced-motion: reduce) {
	.search-strip__bar :deep(.progress-bar__done) {
		transition: none;
	}
}
</style>
