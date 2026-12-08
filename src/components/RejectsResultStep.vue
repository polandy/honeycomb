<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import { computed } from 'vue'
import DeleteStats from './DeleteStats.vue'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { notMovedText, stayedText } from '../trash/rejects-text.ts'

const props = defineProps<{
	flow: LibraryRejectsFlow
}>()

const result = computed(() => props.flow.result.value)
const stats = computed(() => [
	{ value: formatNumber(result.value.moved), label: n('honeycomb', 'photo moved', 'photos moved', result.value.moved) },
	{ value: formatNumber(result.value.files), label: n('honeycomb', 'file', 'files', result.value.files) },
	{ value: formatFileSize(result.value.bytes), label: t('honeycomb', 'freed later') },
])
const withProblems = computed(() => result.value.failed || result.value.problems.length > 0)
/** "Stopped. 1 rejected photo was not moved.", or the failed request, in one line (DELETE-005.12). */
const ending = computed(() => {
	const { stopped, failed, notMoved } = result.value
	const parts = [
		stopped ? t('honeycomb', 'Stopped.') : '',
		failed ? t('honeycomb', 'A request failed; nothing more was sent.') : '',
		notMoved > 0 ? notMovedText(notMoved) : '',
	]
	return parts.filter((part) => part !== '').join(' ')
})
</script>

<template>
	<div class="rejects-result">
		<h3>{{ withProblems ? t('honeycomb', 'Deleted with problems') : t('honeycomb', 'Rejected photos deleted') }}</h3>
		<DeleteStats :stats="stats" />
		<p v-if="ending !== ''">
			{{ ending }}
		</p>
		<p v-if="result.stayed > 0">
			{{ stayedText(result.stayed) }}
		</p>
		<ul v-if="result.problems.length > 0" class="rejects-result__problems" :aria-label="t('honeycomb', 'Files not moved')">
			<li v-for="(problem, index) in result.problems" :key="index">
				<span class="rejects-result__name">{{ problem.name }}</span>
				<span class="rejects-result__reason">{{ problem.reason }}</span>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.rejects-result__problems li {
	display: flex;
	flex-wrap: wrap;
	gap: 0 calc(2 * var(--default-grid-baseline));
}

.rejects-result__name {
	font-weight: bold;
	overflow-wrap: anywhere;
}

.rejects-result__reason {
	color: var(--color-text-maxcontrast);
}
</style>
