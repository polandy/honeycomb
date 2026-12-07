<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PatternProblem } from '../logic/name-template/patterns.ts'

import { computed } from 'vue'
import { templateProblemText } from '../move/name-template-text.ts'

const props = defineProps<{
	template: string
	problem: PatternProblem
	/** Where the problem is, from 1. */
	column: number
}>()

const shown = computed(() => `${props.template}\n${' '.repeat(props.column - 1)}^ ${templateProblemText(props.template, props.problem, props.column)}`)
</script>

<template>
	<pre class="name-template-problem" role="alert" translate="no">{{ shown }}</pre>
</template>

<style scoped>
.name-template-problem {
	overflow-x: auto;
	margin: 0;
	padding: calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-element);
	background: var(--color-warning);
	color: var(--color-warning-text, var(--color-main-text));
	font-family: var(--font-face-monospace, monospace);
	white-space: pre;
}
</style>
