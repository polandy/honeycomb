<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RunState } from '../../shared/feedback.ts'
import type { SelectionFolders } from '../register.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import RunProgress from '../../components/RunProgress.vue'
import { t } from '../../shared/l10n.ts'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { brokenText, closeWindowText } from '../selection-folders-scan-text.ts'
import { pauseText, pausingText, resumeText, ruleCountsText, scanJobTitle } from '../selection-folders-text.ts'

const props = defineProps<{
	scan: SelectionFolders['scan']
	/** The run is on, paused included. */
	active: boolean
	/** The state and the line of the progress bar. */
	state: RunState
	text: string
}>()

const emit = defineEmits<{
	resume: []
}>()

const run = props.scan.scan
const status = props.scan.status
const broken = props.scan.broken
</script>

<template>
	<template v-if="props.active && run !== null">
		<RunProgress
			:label="scanJobTitle()"
			:state="props.state"
			:done="props.scan.place.value?.done ?? 0"
			:total="props.scan.place.value?.total ?? null"
			unit="photos"
			:text="props.text"
			stoppable
			@stop="props.scan.stop()" />
		<p class="scan-run-panel__facts">
			{{ ruleCountsText(run.counts) }}
		</p>
		<p v-if="status === 'running' || status === 'pausing'" class="scan-run-panel__facts" data-close-window>
			{{ closeWindowText() }}
		</p>
		<div class="scan-run-panel__actions">
			<NcButton v-if="status === 'running' || status === 'pausing'" v-bind="status === 'running' ? tip(pauseText()) : blockedTip(pausingText(), t('honeycomb', 'The running step ends first'))" @click="props.scan.pause()">
				{{ status === 'running' ? pauseText() : pausingText() }}
			</NcButton>
			<NcButton
				v-if="status === 'paused'"
				variant="primary"
				v-bind="tip(resumeText())"
				@click="emit('resume')">
				{{ resumeText() }}
			</NcButton>
		</div>
	</template>
	<NcNoteCard v-else-if="broken !== null && run !== null" :type="broken === 'interrupted' ? 'info' : 'error'" data-interrupted-scan>
		<p>{{ brokenText(broken, run.passes.match.done, run.copies) }}</p>
		<NcButton variant="primary" v-bind="tip(resumeText())" @click="emit('resume')">
			{{ resumeText() }}
		</NcButton>
	</NcNoteCard>
</template>

<style scoped>
.scan-run-panel__facts {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.scan-run-panel__actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
}
</style>
