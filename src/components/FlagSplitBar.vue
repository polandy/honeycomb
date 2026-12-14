<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Flag } from '../logic/decision.ts'

import { computed } from 'vue'
import { flagSplit } from '../logic/flag-split.ts'
import { formatNumber, formatPercent, PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	counts: Readonly<Record<Flag, number>>
	/** Whether the line of what stays adds the reject rate. */
	rate?: boolean
}>(), { rate: false })

const split = computed(() => flagSplit(props.counts))
/** Each part's word with its count, never colour alone (STATS-001.96). */
const words = computed(() => split.value.parts.map(({ flag, count }) => {
	const value = formatNumber(count)
	const word = {
		rejected: () => t('honeycomb', '{count} rejected', { count: value }, undefined, PLAIN_TEXT),
		unflagged: () => t('honeycomb', '{count} unflagged', { count: value }, undefined, PLAIN_TEXT),
		picked: () => t('honeycomb', '{count} picked', { count: value }, undefined, PLAIN_TEXT),
	}[flag]()
	return { flag, word }
}))
const label = computed(() => words.value.map(({ word }) => word).join(', '))
const stays = computed(() => {
	const { stays: kept, total, rejectRate } = split.value
	const line = t('honeycomb', '{stays} of {total} photos stay', { stays: formatNumber(kept), total: formatNumber(total) }, undefined, PLAIN_TEXT)
	return props.rate && rejectRate !== null
		? t('honeycomb', '{line} · reject rate {rate}', { line, rate: formatPercent(rejectRate) }, undefined, PLAIN_TEXT)
		: line
})
</script>

<template>
	<div class="flag-split">
		<div class="flag-split__bar" role="img" :aria-label="label">
			<template v-for="part in split.parts" :key="part.flag">
				<i
					v-if="part.count > 0"
					class="flag-split__part"
					:class="`flag-split__part--${part.flag}`"
					:style="{ width: `${part.share}%` }" />
			</template>
		</div>
		<ul class="flag-split__legend" aria-hidden="true">
			<li
				v-for="{ flag, word } in words"
				:key="flag"
				class="flag-split__word"
				:class="`flag-split__word--${flag}`">
				{{ word }}
			</li>
		</ul>
		<p class="flag-split__stay">
			{{ stays }}
		</p>
	</div>
</template>

<style scoped>
.flag-split {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	margin-block-end: calc(2 * var(--default-grid-baseline));
}

.flag-split__bar {
	display: flex;
	height: calc(3 * var(--default-grid-baseline));
	overflow: hidden;
	border-radius: var(--border-radius);
	background: var(--color-background-dark);
}

.flag-split__part {
	/* A share that rounds to nothing stays visible beside its word. */
	min-width: 4px;
}

.flag-split__part--rejected,
.flag-split__word--rejected::before {
	background: repeating-linear-gradient(135deg, var(--color-error-text) 0 3px, transparent 3px 6px);
}

.flag-split__part--unflagged,
.flag-split__word--unflagged::before {
	background: var(--color-text-maxcontrast);
}

.flag-split__part--picked,
.flag-split__word--picked::before {
	background: var(--color-success-text);
}

.flag-split__legend {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline) calc(4 * var(--default-grid-baseline));
	margin: 0;
	padding: 0;
	list-style: none;
	font-variant-numeric: tabular-nums;
}

.flag-split__word::before {
	content: '';
	display: inline-block;
	width: 10px;
	height: 10px;
	margin-inline-end: var(--default-grid-baseline);
	border-radius: 2px;
}

.flag-split__stay {
	margin: 0;
	font-weight: bold;
}
</style>
