<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CountState } from '../logic/decision.ts'

import { computed } from 'vue'
import DecidedCount from './DecidedCount.vue'
import ProgressBar from './ProgressBar.vue'
import { cullProgressShortText, cullProgressText, shownDecidedText } from '../cull/decision-text.ts'
import { COUNT_STATE } from '../logic/decision.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	decided: number
	total: number
	/** The photos the grid shows while the filters hide some, else null. */
	shown: number | null
	/** Whether the folder set was cut, so the numbers count the shown photos only. */
	cut?: boolean
	/** Whether the decided count can be shown (DECISIONS-002.26). */
	count?: CountState | undefined
}>(), { count: COUNT_STATE.FINAL })

const final = computed(() => props.count === COUNT_STATE.FINAL)
const progressText = (label: string | null) => cullProgressText(props.decided, props.total, props.shown, label)
const shortText = (label: string | null) => cullProgressShortText(props.decided, props.total, props.shown, label)
</script>

<template>
	<div class="cull-progress" v-bind="props.cut && final ? tip(shownDecidedText(props.decided, props.total)) : {}">
		<span class="cull-progress__count" aria-live="polite"><DecidedCount
			:decided="props.decided"
			:total="props.total"
			:count="props.count"
			:text="progressText" /></span>
		<span class="cull-progress__count-short" aria-live="polite"><DecidedCount
			:decided="props.decided"
			:total="props.total"
			:count="props.count"
			:text="shortText" /></span>
		<ProgressBar
			class="cull-progress__bar"
			:class="{ 'cull-progress__bar--unread': !final }"
			:label="t('honeycomb', 'Decided')"
			:value="props.decided"
			:max="props.total" />
	</div>
</template>

<style scoped>
.cull-progress {
	display: flex;
	flex-wrap: nowrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
}

.cull-progress__count,
.cull-progress__count-short {
	white-space: nowrap;
	font-weight: bold;
	font-variant-numeric: tabular-nums;
}

.cull-progress__count-short {
	display: none;
}

.cull-progress__bar {
	flex: 0 1 80px;
	min-width: 16px;
}

/* Keeps its room, so nothing jumps when the count arrives. */
.cull-progress__bar--unread {
	visibility: hidden;
}

/* The counter alone carries the progress where the toolbar has no room for its bar. */
@media (max-width: 899px) {
	.cull-progress__bar {
		display: none;
	}
}
</style>
