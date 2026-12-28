<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RunUnit } from '../shared/feedback-text.ts'
import type { RunEnd, RunState } from '../shared/feedback.ts'

import { computed, watch } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import ProgressBar from './ProgressBar.vue'
import { countOfText, stoppingText } from '../shared/feedback-text.ts'
import { announcedStep, isRunEnd } from '../shared/feedback.ts'
import { t } from '../shared/l10n.ts'
import { statusRegion } from '../shared/status-region.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The bar's accessible name, e.g. "Moving to trash". */
	label: string
	state: RunState
	done: number
	/** The total, or null while it is not known yet. */
	total: number | null
	unit: RunUnit
	/** The line: the progress while running, the report once ended. */
	text: string
	/** Whether the run can stop, which offers Stop. */
	stoppable?: boolean
}>()

const emit = defineEmits<{
	/** The user pressed Stop. */
	stop: []
}>()

const NOTE_TYPES: Readonly<Record<RunEnd, 'success' | 'warning' | 'error'>> = { done: 'success', partial: 'warning', stopped: 'warning', failed: 'error' }

const end = computed(() => (isRunEnd(props.state) ? props.state : null))
const valueText = computed(() => (props.total === null ? props.text : countOfText(props.done, props.total, props.unit)))

// Start, each quarter and the end change the key; each count does not (APP-005.6).
const announced = computed(() => (end.value !== null ? `end:${end.value}` : `step:${props.total === null ? 0 : announcedStep(props.done, props.total)}`))
watch(announced, () => statusRegion.announce(props.text), { immediate: true })
</script>

<template>
	<div class="run-progress">
		<NcNoteCard v-if="end !== null" :type="NOTE_TYPES[end]">
			<p>{{ props.text }}</p>
			<div class="run-progress__actions">
				<slot name="actions" />
			</div>
		</NcNoteCard>
		<template v-else>
			<p class="run-progress__line">
				{{ props.text }}
			</p>
			<div class="run-progress__bar-row">
				<ProgressBar
					size="full"
					:label="props.label"
					:value="props.done"
					:max="props.total ?? 0"
					:indeterminate="props.total === null"
					:valueText="valueText" />
				<BusyButton
					v-if="props.stoppable"
					class="run-progress__stop"
					:busyLabel="stoppingText()"
					:busy="props.state === 'stopping'"
					v-bind="tip(t('honeycomb', 'Stop'))"
					@click="emit('stop')">
					{{ t('honeycomb', 'Stop') }}
				</BusyButton>
			</div>
		</template>
	</div>
</template>

<style scoped>
.run-progress__bar-row {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
}

.run-progress__stop {
	flex-shrink: 0;
}

.run-progress__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
	margin-block-start: var(--default-grid-baseline);
}
</style>
