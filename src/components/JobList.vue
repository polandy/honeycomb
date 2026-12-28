<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { JobKind, Jobs } from '../shared/jobs.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import ProgressBar from './ProgressBar.vue'
import { jobRowText } from '../shared/feedback-text.ts'
import { isJobEnd } from '../shared/jobs.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The background jobs whose rows show (APP-001.32). */
	jobs: Jobs
}>()

const emit = defineEmits<{
	/** Opens the view of the job of the kind. */
	open: [kind: JobKind]
}>()

/** A job with a result of its own shows it; the others open their view. */
function open(kind: JobKind) {
	if (!props.jobs.open(kind)) {
		emit('open', kind)
	}
}
</script>

<template>
	<ul class="job-list">
		<li
			v-for="row in props.jobs.rows.value"
			:key="row.kind"
			class="job-list__row"
			data-job-row>
			<span class="job-list__text">{{ jobRowText(row.title, row.done, row.total, row.status) }}</span>
			<ProgressBar
				class="job-list__bar"
				size="full"
				:label="row.title"
				:value="row.done"
				:max="row.total ?? 0"
				:indeterminate="row.total === null" />
			<span v-if="row.detail !== ''" class="job-list__detail">{{ row.detail }}</span>
			<div class="job-list__actions">
				<NcButton
					v-if="row.status === 'running' && row.pausable !== false && props.jobs.canPause(row.kind)"
					size="small"
					v-bind="tip(t('honeycomb', 'Pause'))"
					@click="props.jobs.pause(row.kind)">
					{{ t('honeycomb', 'Pause') }}
				</NcButton>
				<NcButton
					v-if="row.status === 'paused' || row.resumable === true"
					size="small"
					v-bind="tip(t('honeycomb', 'Resume'))"
					@click="props.jobs.resume(row.kind)">
					{{ t('honeycomb', 'Resume') }}
				</NcButton>
				<NcButton
					v-if="['running', 'pausing', 'paused'].includes(row.status)"
					size="small"
					v-bind="tip(t('honeycomb', 'Stop'))"
					@click="props.jobs.stop(row.kind)">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton
					size="small"
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Open'))"
					@click="open(row.kind)">
					{{ t('honeycomb', 'Open') }}
				</NcButton>
				<NcButton
					v-if="isJobEnd(row.status)"
					size="small"
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Dismiss'))"
					@click="props.jobs.dismiss(row.kind)">
					{{ t('honeycomb', 'Dismiss') }}
				</NcButton>
			</div>
		</li>
	</ul>
</template>

<style scoped>
.job-list {
	display: flex;
	flex-direction: column;
	gap: calc(3 * var(--default-grid-baseline));
	margin: 0;
	padding: 0 calc(2 * var(--default-grid-baseline));
	list-style: none;
}

.job-list__row {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
}

.job-list__text {
	font-variant-numeric: tabular-nums;
}

.job-list__detail {
	color: var(--color-text-maxcontrast);
}

.job-list__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
