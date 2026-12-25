<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TrashRun } from '../trash/trash-run.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import ModalPanel from './ModalPanel.vue'
import RunProgress from './RunProgress.vue'
import { formatDuration, formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { movingLineText, movingTitleText } from '../trash/trash-text.ts'

const props = defineProps<{
	run: TrashRun
	/** Whether 10 s passed without an answer. */
	stalled: boolean
	/** Where the dialog opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
}>()

const emit = defineEmits<{
	stop: []
	background: []
}>()

const stopping = computed(() => props.run.phase === 'stopping')
const percent = computed(() => (props.run.total > 0 ? Math.round(100 * props.run.done / props.run.total) : 0))
const line = computed(() => (stopping.value ? t('honeycomb', 'Stopping after the photo in progress') : movingLineText(props.run.done, props.run.total)))
const timeLeft = computed(() => (props.run.etaMs === null ? t('honeycomb', 'Estimating time left') : t('honeycomb', '{time} left', { time: formatDuration(props.run.etaMs) }, undefined, PLAIN_TEXT)))
const facts = computed(() => [
	timeLeft.value,
	n('honeycomb', '{count} file moved', '{count} files moved', props.run.files, { count: formatNumber(props.run.files) }, PLAIN_TEXT),
	t('honeycomb', '{size} freed', { size: formatFileSize(props.run.bytes) }, undefined, PLAIN_TEXT),
	t('honeycomb', '{time} elapsed', { time: formatDuration(props.run.elapsedMs) }, undefined, PLAIN_TEXT),
])
</script>

<template>
	<ModalPanel
		class="trash-run"
		:title="movingTitleText(props.run.total)"
		:container="props.container"
		@close="emit('background')">
		<RunProgress
			:label="t('honeycomb', 'Moving to trash')"
			:state="stopping ? 'stopping' : 'running'"
			:done="props.run.done"
			:total="props.run.total"
			unit="photos"
			:text="line"
			stoppable
			@stop="emit('stop')" />
		<p class="trash-run__percent">
			{{ percent }}%
		</p>
		<p class="trash-run__facts">
			{{ facts.join(' · ') }}
		</p>
		<div v-if="props.run.recent.length > 0" class="trash-run__recent">
			<strong>{{ t('honeycomb', 'Just moved') }}</strong>
			<ul>
				<li v-for="name in props.run.recent" :key="name">
					{{ name }}
				</li>
			</ul>
		</div>
		<p v-if="props.run.current !== null" class="trash-run__current">
			{{ t('honeycomb', 'Now: {name}', { name: props.run.current }, undefined, PLAIN_TEXT) }}
		</p>
		<NcNoteCard v-if="props.stalled" type="warning">
			{{ t('honeycomb', 'Still working — nothing is lost') }}
		</NcNoteCard>
		<p class="trash-run__keep">
			{{ t('honeycomb', 'Keep this tab open until it ends') }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Run in background'))" @click="emit('background')">
				{{ t('honeycomb', 'Run in background') }}
			</NcButton>
			<BusyButton :busy="true" :busyLabel="t('honeycomb', 'Moving to trash…')" v-bind="tip(t('honeycomb', 'Moving to trash…'))" />
		</template>
	</ModalPanel>
</template>

<style scoped>
.trash-run__percent,
.trash-run__facts,
.trash-run__current,
.trash-run__keep {
	margin: calc(var(--default-grid-baseline) * 2) 0 0;
	color: var(--color-text-maxcontrast);
}

.trash-run__recent ul {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 3);
	margin: var(--default-grid-baseline) 0 0;
	padding: 0;
	list-style: none;
}
</style>
