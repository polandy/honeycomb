<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RunState } from '../../shared/feedback.ts'
import type { MoveReport } from '../move-run.ts'

import { computed } from 'vue'
import RunProgress from '../../components/RunProgress.vue'
import { moveEndText, moveFailedText, moveJobTitle, moveProgressText, moveReasonText } from '../selection-folders-move-text.ts'
import { trashUnansweredText } from '../selection-folders-text.ts'

const props = defineProps<{
	state: 'idle' | RunState
	done: number
	total: number
	report: MoveReport | null
	/** The run had no answer in time. */
	unanswered: boolean
}>()

const emit = defineEmits<{
	stop: []
}>()

const kept = computed(() => props.report?.kept ?? [])
const text = computed(() => {
	if (props.unanswered) {
		return trashUnansweredText()
	}
	if (props.state === 'failed') {
		return moveFailedText()
	}
	if (props.state === 'done' || props.state === 'partial' || props.state === 'stopped') {
		return moveEndText(props.state, props.report?.moved ?? 0, props.total)
	}
	return moveProgressText(props.done, props.total)
})
</script>

<template>
	<div v-if="props.state !== 'idle'" class="move-run-panel" data-move-run>
		<RunProgress
			:label="moveJobTitle()"
			:state="props.state"
			:done="props.done"
			:total="props.total"
			unit="photos"
			:text="text"
			stoppable
			@stop="emit('stop')" />
		<ul v-if="kept.length > 0" class="move-run-panel__kept" data-move-kept>
			<li v-for="photo in kept" :key="photo.leadId">
				<code translate="no">{{ photo.path }}</code>: {{ moveReasonText(photo.reason) }}
			</li>
		</ul>
	</div>
</template>

<style scoped>
.move-run-panel__kept {
	margin: 8px 0 0;
	padding-inline-start: 20px;
	overflow-wrap: anywhere;
}
</style>
