<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SelectionFolders } from '../register.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { JOB_STATUS } from '../../shared/feedback.ts'
import { t } from '../../shared/l10n.ts'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { brokenText, closeWindowText } from '../selection-folders-scan-text.ts'
import { pauseText, pausingText, resumeText, ruleCountsText } from '../selection-folders-text.ts'

const props = defineProps<{
	scan: SelectionFolders['scan']
	/** The run is on, paused included. */
	active: boolean
}>()

const emit = defineEmits<{
	resume: []
}>()

defineSlots<{
	/** What the row holds while no scan runs. */
	default: () => unknown
}>()

const run = props.scan.scan
const status = props.scan.status
const broken = props.scan.broken
const pausing = computed(() => status.value === JOB_STATUS.PAUSING)
const pauseLabel = computed(() => (pausing.value ? pausingText() : pauseText()))
const pauseTip = computed(() => (pausing.value ? blockedTip(pausingText(), t('honeycomb', 'The running step ends first')) : tip(pauseText())))
/** The scan goes on without the page. */
const closable = computed(() => status.value === JOB_STATUS.RUNNING || pausing.value)
</script>

<template>
	<NcNoteCard v-if="!props.active && broken !== null && run !== null" :type="broken === 'interrupted' ? 'info' : 'error'" data-interrupted-scan>
		<p>{{ brokenText(broken, run.passes.match.done, run.copies) }}</p>
		<NcButton variant="primary" v-bind="tip(resumeText())" @click="emit('resume')">
			{{ resumeText() }}
		</NcButton>
	</NcNoteCard>
	<div class="scan-run-panel">
		<div class="scan-run-panel__running" :class="{ 'scan-run-panel__idle': !props.active }" :inert="!props.active">
			<span>{{ run === null ? '' : ruleCountsText(run.counts) }}</span>
			<NcButton
				v-if="status === 'paused'"
				variant="primary"
				v-bind="tip(resumeText())"
				@click="emit('resume')">
				{{ resumeText() }}
			</NcButton>
			<NcButton v-else v-bind="pauseTip" @click="props.scan.pause()">
				{{ pauseLabel }}
			</NcButton>
			<p class="scan-run-panel__facts" :class="{ 'scan-run-panel__idle': !closable }" :data-close-window="closable ? '' : undefined">
				{{ closeWindowText() }}
			</p>
		</div>
		<div :class="{ 'scan-run-panel__idle': props.active }" :inert="props.active">
			<slot />
		</div>
	</div>
</template>

<style scoped>
.scan-run-panel {
	display: grid;
}

/* The two rows share a cell, so nothing below moves when a scan starts or ends. */
.scan-run-panel > * {
	grid-area: 1 / 1;
}

.scan-run-panel__idle {
	visibility: hidden;
}

.scan-run-panel__running {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
}

.scan-run-panel__facts {
	flex-basis: 100%;
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
