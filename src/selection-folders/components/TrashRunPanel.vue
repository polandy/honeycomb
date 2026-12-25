<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RunState } from '../../shared/feedback.ts'
import type { TrashReport } from '../trash-run.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import RunProgress from '../../components/RunProgress.vue'
import { tip } from '../../shared/tooltip-flow.ts'
import { detailsText, keptReasonText, reloadFolderText, scanAgainText, trashEndText, trashFailedText, trashJobTitle, trashProgressText, trashUnansweredText } from '../selection-folders-text.ts'

const props = defineProps<{
	state: 'idle' | RunState
	done: number
	total: number
	report: TrashReport | null
	/** The run had no answer in time. */
	unanswered: boolean
}>()

const emit = defineEmits<{
	stop: []
	scanAgain: []
	reload: []
}>()

const showDetails = ref(false)
const kept = computed(() => props.report?.kept ?? [])
const text = computed(() => {
	if (props.unanswered) {
		return trashUnansweredText()
	}
	if (props.state === 'failed') {
		return trashFailedText()
	}
	if (props.state === 'done' || props.state === 'partial' || props.state === 'stopped') {
		return trashEndText(props.state, props.report?.moved ?? 0, props.total, props.report?.freed ?? 0, kept.value.map((one) => one.reason))
	}
	return trashProgressText(props.done, props.total)
})
</script>

<template>
	<div v-if="props.state !== 'idle'" class="trash-run-panel" data-trash-run>
		<RunProgress
			:label="trashJobTitle()"
			:state="props.state"
			:done="props.done"
			:total="props.total"
			unit="photos"
			:text="text"
			stoppable
			@stop="emit('stop')">
			<template #actions>
				<NcButton
					v-if="kept.length > 0"
					variant="tertiary"
					v-bind="tip(detailsText())"
					@click="showDetails = !showDetails">
					{{ detailsText() }}
				</NcButton>
				<NcButton v-if="props.state === 'partial' && !props.unanswered" v-bind="tip(scanAgainText())" @click="emit('scanAgain')">
					{{ scanAgainText() }}
				</NcButton>
				<NcButton v-if="props.unanswered" v-bind="tip(reloadFolderText())" @click="emit('reload')">
					{{ reloadFolderText() }}
				</NcButton>
			</template>
		</RunProgress>
		<ul v-if="showDetails && kept.length > 0" class="trash-run-panel__kept" data-trash-kept>
			<li v-for="copy in kept" :key="copy.copyId">
				<code translate="no">{{ copy.path }}</code>: {{ keptReasonText(copy.reason) }}
			</li>
		</ul>
	</div>
</template>

<style scoped>
.trash-run-panel__kept {
	margin: 8px 0 0;
	padding-inline-start: 20px;
	overflow-wrap: anywhere;
}
</style>
