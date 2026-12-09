<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import ProgressBar from './ProgressBar.vue'
import { cullProgressShortText, cullProgressText, shownDecidedText } from '../cull/decision-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	decided: number
	total: number
	/** The photos the grid shows while the filters hide some, else null. */
	shown: number | null
	/** Whether the folder set was cut, so the numbers count the shown photos only. */
	cut?: boolean
}>()

const progressText = computed(() => cullProgressText(props.decided, props.total, props.shown))
const shortText = computed(() => cullProgressShortText(props.decided, props.total, props.shown))
</script>

<template>
	<div class="cull-progress" v-bind="props.cut ? tip(shownDecidedText(props.decided, props.total)) : {}">
		<span class="cull-progress__count" aria-live="polite">{{ progressText }}</span>
		<span class="cull-progress__count-short" aria-live="polite">{{ shortText }}</span>
		<ProgressBar
			class="cull-progress__bar"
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

/* The counter alone carries the progress where the toolbar has no room for its bar. */
@media (max-width: 899px) {
	.cull-progress__bar {
		display: none;
	}
}
</style>
