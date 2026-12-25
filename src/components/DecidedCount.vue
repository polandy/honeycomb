<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CountState } from '../logic/decision.ts'

import { computed } from 'vue'
import { COUNT_STATE } from '../logic/decision.ts'
import { formatNumber } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	decided: number
	total: number
	/** Final when absent. */
	count?: CountState | undefined
	/** The text holding `label` as its decided number; the text without the decided part for null. */
	text: (label: string | null) => string
}>(), { count: COUNT_STATE.FINAL })

const settling = computed(() => props.count === COUNT_STATE.SETTLING)

/** The widest text the count can become, which reserves its room so nothing jumps when it arrives. */
const widest = computed(() => (props.count === COUNT_STATE.UNKNOWN ? undefined : props.text(formatNumber(props.total))))
const shown = computed(() => (settling.value ? '' : props.text(props.count === COUNT_STATE.UNKNOWN ? null : formatNumber(props.decided))))
</script>

<template>
	<span
		class="decided-count"
		:class="{ 'decided-count--unread': settling }"
		:data-widest="widest"
		:data-count-placeholder="settling || undefined">
		<span class="decided-count__text">{{ shown }}</span>
	</span>
</template>

<style scoped>
.decided-count {
	display: inline-grid;
	font-variant-numeric: tabular-nums;
}

.decided-count::before {
	content: attr(data-widest);
	grid-area: 1 / 1;
	visibility: hidden;
}

.decided-count__text {
	grid-area: 1 / 1;
}

.decided-count--unread .decided-count__text {
	border-radius: var(--border-radius, 4px);
	background: var(--color-background-darker);
}
</style>
