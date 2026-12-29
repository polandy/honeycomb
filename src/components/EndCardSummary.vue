<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Attention } from '../logic/end-summary.ts'
import type { LoupeFolderEnd } from '../loupe/photo-loupe-props.ts'

import { computed, ref, useId, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import DecidedCount from './DecidedCount.vue'
import FlagSplitBar from './FlagSplitBar.vue'
import { photosText } from '../folders/folders-text.ts'
import { ATTENTION } from '../logic/end-summary.ts'
import { allClearText, attentionMark, attentionText, kindsText, rawStayText, seriesText, sizeText, takenText } from '../loupe/end-card-text.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { tapTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	end: LoupeFolderEnd
	/** The photos the loupe pages through. */
	count: number
}>()

const emit = defineEmits<{
	/** Opens the loupe at the photo of this index, the first not shown yet (BROWSE-003.23). */
	show: [index: number]
	/** *Try again* was pressed, and its button goes (BROWSE-003.32). */
	retried: []
}>()

const tab = ref<'summary' | 'details'>('summary')
const id = useId()
const summary = computed(() => props.end.summary ?? null)
const raw = computed(() => (summary.value === null ? null : rawStayText(summary.value.facts.raw)))
const attention = computed(() => summary.value?.attention ?? [])
const first = computed(() => attention.value[0] ?? null)
/** The attention line's words, which a live region outside the tabs keeps announcing (BROWSE-003.22). */
const firstText = computed(() => (first.value === null ? allClearText(props.count, summary.value?.series === null) : attentionText(first.value)))
/** The tone of an open point: red for a failed save, amber for the rest. */
const toneOf = (point: Attention) => (point.kind === ATTENTION.NOT_SAVED ? 'error' : 'warning')

const TABS = ['summary', 'details'] as const
const tabButtons = useTemplateRef<InstanceType<typeof NcButton>[]>('tabButtons')
/** Saves once more what was not saved. */
function retry(again: () => void) {
	again()
	emit('retried')
}

/** Moves to the other tab by an arrow key, as the tab pattern asks. */
function step(direction: 1 | -1) {
	const next = (TABS.indexOf(tab.value) + direction + TABS.length) % TABS.length
	tab.value = TABS[next]!
	const button: unknown = tabButtons.value?.[next]?.$el
	if (button instanceof HTMLElement) {
		button.focus()
	}
}

/** The end card's decided line with `label` for the decided number; the photos alone for null (DECISIONS-002.26). */
function decidedLine(label: string | null): string {
	const total = formatNumber(props.end.total)
	return label === null ? photosText(props.end.total) : t('honeycomb', '{decided} of {total} decided.', { decided: label, total })
}
</script>

<template>
	<div class="end-card-summary">
		<div class="end-card-summary__tabs" role="tablist">
			<NcButton
				v-for="each in TABS"
				:id="`${id}-${each}`"
				:key="each"
				ref="tabButtons"
				role="tab"
				:variant="tab === each ? 'secondary' : 'tertiary'"
				:aria-selected="tab === each ? 'true' : 'false'"
				:aria-controls="`${id}-pane`"
				:tabindex="tab === each ? 0 : -1"
				v-bind="tip(each === 'summary' ? t('honeycomb', 'Summary') : t('honeycomb', 'Details'))"
				@keydown.right.stop.prevent="step(1)"
				@keydown.left.stop.prevent="step(-1)"
				@click="tab = each">
				{{ each === 'summary' ? t('honeycomb', 'Summary') : t('honeycomb', 'Details') }}
			</NcButton>
		</div>
		<div
			:id="`${id}-pane`"
			class="end-card-summary__pane"
			role="tabpanel"
			:aria-labelledby="`${id}-${tab}`">
			<template v-if="tab === 'summary'">
				<FlagSplitBar v-if="props.end.flags" :counts="props.end.flags" rate />
				<p v-else class="end-card-summary__line">
					<DecidedCount
						:decided="props.end.decided"
						:total="props.end.total"
						:count="props.end.count"
						:text="decidedLine" />
				</p>
				<p v-if="summary !== null" class="end-card-summary__facts">
					<span v-if="raw !== null" class="end-card-summary__raw">{{ raw }}</span>
					<span v-else class="end-card-summary__raw end-card-summary__raw--none">{{ t('honeycomb', 'No RAW files') }}</span>
					<span
						class="end-card-summary__size"
						:class="{ 'end-card-summary__size--deleting': summary.facts.deleting !== null }"
						v-bind="tapTip(t('honeycomb', 'Folder size now → after the rejects go, sidecars included'))">{{ sizeText(summary.facts) }}</span>
				</p>
				<div
					class="end-card-summary__attention"
					:class="first === null ? '' : `end-card-summary__attention--${toneOf(first)}`">
					<span aria-hidden="true">{{ attentionMark(first) }}</span>
					<span class="end-card-summary__point">{{ firstText }}</span>
					<NcButton
						v-if="attention.length > 1"
						variant="tertiary"
						:aria-label="t('honeycomb', '{count} more in Details', { count: formatNumber(attention.length - 1) })"
						v-bind="tip(t('honeycomb', '{count} more in Details', { count: formatNumber(attention.length - 1) }))"
						@click="tab = 'details'">
						+{{ formatNumber(attention.length - 1) }}
					</NcButton>
					<NcButton
						v-if="first?.kind === ATTENTION.NOT_SAVED && summary?.retry"
						variant="tertiary"
						v-bind="tip(t('honeycomb', 'Try again'))"
						@click="retry(summary.retry)">
						{{ t('honeycomb', 'Try again') }}
					</NcButton>
					<NcButton
						v-if="first?.kind === ATTENTION.SERIES"
						variant="tertiary"
						v-bind="tip(t('honeycomb', 'Open the first'))"
						@click="summary?.openSeries?.()">
						{{ t('honeycomb', 'Open the first') }}
					</NcButton>
					<NcButton
						v-if="first?.kind === ATTENTION.NOT_SHOWN"
						variant="tertiary"
						v-bind="tip(t('honeycomb', 'Show'))"
						@click="emit('show', first.first)">
						{{ t('honeycomb', 'Show') }}
					</NcButton>
				</div>
			</template>
			<dl v-else class="end-card-summary__details">
				<template v-for="point in attention" :key="point.kind">
					<dt :class="`end-card-summary__${toneOf(point)}`" aria-hidden="true">
						{{ attentionMark(point) }}
					</dt>
					<dd :class="`end-card-summary__${toneOf(point)}`">
						{{ attentionText(point) }}
					</dd>
				</template>
				<template v-if="summary !== null">
					<dt>{{ t('honeycomb', 'Photos') }}</dt>
					<dd>{{ kindsText(props.end.total, summary.facts.kinds) }}</dd>
					<template v-if="summary.series !== undefined">
						<dt>{{ t('honeycomb', 'Series') }}</dt>
						<dd>{{ seriesText(summary.series) }}</dd>
					</template>
					<dt>{{ t('honeycomb', 'Taken') }}</dt>
					<dd>{{ takenText(summary.facts.taken) }}</dd>
				</template>
			</dl>
		</div>
		<p class="hidden-visually" role="status" aria-live="polite">
			{{ firstText }}
		</p>
	</div>
</template>

<style scoped>
/* One height for every folder and tab; the buttons below never move (BROWSE-003.20). */
.end-card-summary {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	height: 191px;
	min-height: 0;
}

.end-card-summary__tabs {
	display: flex;
	flex: none;
	gap: var(--default-grid-baseline);
}

/* A finger reaches the tabs on a phone too (BROWSE-003.15). */
@media (max-width: 599px) {
	.end-card-summary__tabs {
		--default-clickable-area: 44px;
	}
}

.end-card-summary__pane {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	min-height: 0;
	overflow: auto;
	font-size: 0.9em;
	font-variant-numeric: tabular-nums;
}

/* Every summary line stays one line. */
.end-card-summary__pane :deep(.flag-split) {
	gap: var(--default-grid-baseline);
	margin: 0;
}

.end-card-summary__pane :deep(.flag-split__legend) {
	flex-wrap: nowrap;
	overflow: hidden;
	white-space: nowrap;
}

.end-card-summary__pane :deep(.flag-split__stay),
.end-card-summary__line {
	overflow: hidden;
	margin: 0;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.end-card-summary__facts {
	display: flex;
	flex: none;
	justify-content: space-between;
	gap: calc(3 * var(--default-grid-baseline));
	height: 1.4em;
	margin: 0;
	line-height: 1.4em;
	white-space: nowrap;
}

.end-card-summary__facts > span {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

.end-card-summary__raw--none {
	color: var(--color-text-maxcontrast);
}

.end-card-summary__size {
	text-align: end;
}

.end-card-summary__size--deleting {
	color: var(--color-warning-text);
	font-weight: bold;
}

.end-card-summary__attention {
	display: flex;
	flex: none;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
	margin-top: auto;
	padding-inline: calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-large);
	background-color: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
}

.end-card-summary__attention--warning {
	color: var(--color-warning-text);
	font-weight: bold;
}

.end-card-summary__attention--error {
	color: var(--color-error-text);
	font-weight: bold;
}

.end-card-summary__point {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.end-card-summary__details {
	display: grid;
	grid-template-columns: auto 1fr;
	gap: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	margin: 0;
}

.end-card-summary__details dt {
	color: var(--color-text-maxcontrast);
}

.end-card-summary__details dd {
	margin: 0;
	text-align: end;
}

.end-card-summary__details .end-card-summary__warning {
	color: var(--color-warning-text);
	font-weight: bold;
}

.end-card-summary__details .end-card-summary__error {
	color: var(--color-error-text);
	font-weight: bold;
}
</style>
