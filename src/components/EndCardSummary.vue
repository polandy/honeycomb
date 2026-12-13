<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LoupeFolderEnd } from '../loupe/photo-loupe-props.ts'

import { computed, ref, useId } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import FlagSplitBar from './FlagSplitBar.vue'
import { allClearText, attentionMark, attentionText, kindsText, MARK, rawStayText, sizeText, takenText } from '../loupe/end-card-text.ts'
import { formatNumber, t } from '../shared/l10n.ts'

const props = defineProps<{
	end: LoupeFolderEnd
	/** The photos the loupe pages through. */
	count: number
}>()

const emit = defineEmits<{
	/** Opens the loupe at the photo of this index, the first not shown yet (BROWSE-003.23). */
	show: [index: number]
}>()

const tab = ref<'summary' | 'details'>('summary')
const id = useId()
const summary = computed(() => props.end.summary ?? null)
const raw = computed(() => (summary.value === null ? null : rawStayText(summary.value.facts.raw)))
const attention = computed(() => summary.value?.attention ?? [])
const first = computed(() => attention.value[0] ?? null)
</script>

<template>
	<div class="end-card-summary">
		<div class="end-card-summary__tabs" role="tablist">
			<NcButton
				:id="`${id}-summary`"
				role="tab"
				:variant="tab === 'summary' ? 'secondary' : 'tertiary'"
				:aria-selected="tab === 'summary' ? 'true' : 'false'"
				:aria-controls="`${id}-pane`"
				@click="tab = 'summary'">
				{{ t('honeycomb', 'Summary') }}
			</NcButton>
			<NcButton
				:id="`${id}-details`"
				role="tab"
				:variant="tab === 'details' ? 'secondary' : 'tertiary'"
				:aria-selected="tab === 'details' ? 'true' : 'false'"
				:aria-controls="`${id}-pane`"
				@click="tab = 'details'">
				{{ t('honeycomb', 'Details') }}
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
					{{ t('honeycomb', '{decided} of {total} decided.', { decided: formatNumber(props.end.decided), total: formatNumber(props.end.total) }) }}
				</p>
				<p v-if="summary !== null" class="end-card-summary__facts">
					<span v-if="raw !== null" class="end-card-summary__raw">{{ raw }}</span>
					<span v-else class="end-card-summary__raw end-card-summary__raw--none">{{ t('honeycomb', 'No RAW files') }}</span>
					<span
						class="end-card-summary__size"
						:class="{ 'end-card-summary__size--deleting': summary.facts.deleting !== null }"
						:title="t('honeycomb', 'Folder size now → after the rejects go, sidecars included')">{{ sizeText(summary.facts) }}</span>
				</p>
				<div
					class="end-card-summary__attention"
					:class="first === null ? '' : first.kind === 'notSaved' ? 'end-card-summary__attention--error' : 'end-card-summary__attention--warning'"
					role="status"
					aria-live="polite">
					<span aria-hidden="true">{{ attentionMark(first) }}</span>
					<span class="end-card-summary__point">{{ first === null ? allClearText(props.count) : attentionText(first) }}</span>
					<NcButton
						v-if="attention.length > 1"
						variant="tertiary"
						:aria-label="t('honeycomb', '{count} more in Details', { count: formatNumber(attention.length - 1) })"
						@click="tab = 'details'">
						+{{ formatNumber(attention.length - 1) }}
					</NcButton>
					<NcButton v-if="first?.kind === 'notShown'" variant="tertiary" @click="emit('show', first.first)">
						{{ t('honeycomb', 'Show') }}
					</NcButton>
				</div>
			</template>
			<dl v-else class="end-card-summary__details">
				<template v-for="point in attention" :key="point.kind">
					<dt class="end-card-summary__warning" aria-hidden="true">
						{{ MARK.warning }}
					</dt>
					<dd class="end-card-summary__warning">
						{{ attentionText(point) }}
					</dd>
				</template>
				<template v-if="summary !== null">
					<dt>{{ t('honeycomb', 'Photos') }}</dt>
					<dd>{{ kindsText(props.end.total, summary.facts.kinds) }}</dd>
					<dt>{{ t('honeycomb', 'Taken') }}</dt>
					<dd>{{ takenText(summary.facts.taken) }}</dd>
				</template>
			</dl>
		</div>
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
	min-height: 44px;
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
</style>
