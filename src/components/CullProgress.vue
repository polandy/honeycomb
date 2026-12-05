<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import ProgressBar from './ProgressBar.vue'
import { cullProgressText } from '../cull/decision-text.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	decided: number
	total: number
	/** The photos the grid shows while the filters hide some, else null. */
	shown: number | null
}>()

const progressText = computed(() => cullProgressText(props.decided, props.total, props.shown))
</script>

<template>
	<div class="cull-progress">
		<span class="cull-progress__count" aria-live="polite">{{ progressText }}</span>
		<ProgressBar :label="t('honeycomb', 'Decided')" :value="props.decided" :max="props.total" />
	</div>
</template>

<style scoped>
.cull-progress {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
}

.cull-progress__count {
	font-weight: bold;
	font-variant-numeric: tabular-nums;
}
</style>
