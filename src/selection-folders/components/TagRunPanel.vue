<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RunState } from '../../shared/feedback.ts'
import type { TagReport } from '../tag-run.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import RunProgress from '../../components/RunProgress.vue'
import { tip } from '../../shared/tooltip-flow.ts'
import { detailsText, removeTagsText, tagEndText, tagFailedText, tagFailureText, tagJobTitle, tagProgressText, tagsWrittenText, tryFailedAgainText, untagFailedText, untagJobTitle } from '../selection-folders-text.ts'

const props = defineProps<{
	mode: 'tag' | 'remove'
	/** `idle` shows the written tags of an earlier run, if any. */
	state: 'idle' | RunState
	done: number
	total: number
	report: TagReport | null
	/** The photos whose tags of the last run are on and not removed. */
	written: number
}>()

const emit = defineEmits<{
	stop: []
	remove: []
	retry: []
}>()

const showDetails = ref(false)
const ended = computed(() => props.state === 'done' || props.state === 'partial' || props.state === 'stopped' || props.state === 'failed')
const failed = computed(() => props.report?.failed ?? [])
const text = computed(() => {
	if (props.state === 'failed') {
		return props.mode === 'tag' ? tagFailedText() : untagFailedText()
	}
	if (props.state === 'done' || props.state === 'partial' || props.state === 'stopped') {
		return tagEndText(props.mode, props.state, props.report?.done ?? props.done, props.total, failed.value.length)
	}
	return tagProgressText(props.mode, props.done, props.total)
})
/** *Remove these tags* is offered while tags of the run stay on. */
const removable = computed(() => props.written > 0 && (props.state === 'idle' || props.state === 'done' || props.state === 'partial' || props.state === 'stopped'))
</script>

<template>
	<div v-if="props.state !== 'idle'" class="tag-run-panel" data-tag-run>
		<RunProgress
			:label="props.mode === 'tag' ? tagJobTitle() : untagJobTitle()"
			:state="props.state"
			:done="props.done"
			:total="props.total"
			unit="photos"
			:text="text"
			stoppable
			@stop="emit('stop')">
			<template #actions>
				<NcButton v-if="removable" v-bind="tip(removeTagsText())" @click="emit('remove')">
					{{ removeTagsText() }}
				</NcButton>
				<NcButton
					v-if="failed.length > 0"
					variant="tertiary"
					data-tag-details
					v-bind="tip(detailsText())"
					@click="showDetails = !showDetails">
					{{ detailsText() }}
				</NcButton>
				<NcButton v-if="props.mode === 'tag' && failed.length > 0" v-bind="tip(tryFailedAgainText())" @click="emit('retry')">
					{{ tryFailedAgainText() }}
				</NcButton>
			</template>
		</RunProgress>
		<ul v-if="ended && showDetails" class="tag-run-panel__failures" data-tag-failures>
			<li v-for="failure in failed" :key="failure.fileId">
				<code translate="no">{{ failure.path }}</code> · {{ tagFailureText(failure.reason) }}
			</li>
		</ul>
	</div>
	<NcNoteCard v-else-if="removable" type="success" data-tags-written>
		<p>{{ tagsWrittenText(props.written) }}</p>
		<NcButton v-bind="tip(removeTagsText())" @click="emit('remove')">
			{{ removeTagsText() }}
		</NcButton>
	</NcNoteCard>
</template>

<style scoped>
.tag-run-panel__failures {
	margin: 8px 0 0;
	padding-inline-start: 20px;
	overflow-wrap: anywhere;
}
</style>
