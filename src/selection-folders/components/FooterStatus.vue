<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FooterRun } from '../footer-status.ts'

import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import AppIcon from '../../components/AppIcon.vue'
import BusyButton from '../../components/BusyButton.vue'
import ProgressBar from '../../components/ProgressBar.vue'
import RunDetails from './RunDetails.vue'
import { countOfText, stoppingText } from '../../shared/feedback-text.ts'
import { announcedStep, isRunEnd } from '../../shared/feedback.ts'
import { t } from '../../shared/l10n.ts'
import { statusRegion } from '../../shared/status-region.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { detailsText } from '../selection-folders-text.ts'

const props = defineProps<{
	/** The run going on or the last one the user started. */
	run: FooterRun | null
	/** The line without a run: the tags an earlier run wrote. */
	resting: string
	/** The next step. */
	next: string
}>()

const showDetails = ref(false)
const running = computed(() => props.run !== null && !isRunEnd(props.run.state))
const text = computed(() => props.run?.text ?? props.resting)
/** The attribute that names the run in the page, e.g. `data-tag-run`. */
const marker = computed(() => (props.run === null ? (props.resting === '' ? {} : { 'data-tags-written': '' }) : { [`data-${props.run.kind}-run`]: '' }))

// Start, each quarter and the end change the key; each count does not (APP-005.6).
const announced = computed(() => {
	const run = props.run
	return run === null ? null : `${run.kind}:${run.label}:${isRunEnd(run.state) ? run.state : announcedStep(run.done, run.total)}`
})
watch(announced, (now) => {
	if (now !== null) {
		statusRegion.announce(text.value)
	}
}, { immediate: running.value })
watch(running, () => (showDetails.value = false))
</script>

<template>
	<div class="footer-status" v-bind="marker" data-step-status>
		<span class="footer-status__icon" aria-hidden="true">
			<NcLoadingIcon v-if="running && !props.run!.paused" :size="20" data-running />
			<AppIcon v-else-if="props.run !== null || props.resting !== ''" :name="props.run === null || props.run.state === 'done' ? 'check' : 'info'" />
		</span>
		<div class="footer-status__lines">
			<p class="footer-status__line" data-step-text>
				{{ text }}
			</p>
			<div v-if="running" class="footer-status__line footer-status__line--second footer-status__line--bar">
				<ProgressBar
					size="full"
					:label="props.run!.label"
					:value="props.run!.done"
					:max="props.run!.total"
					:indeterminate="props.run!.total === 0"
					:valueText="countOfText(props.run!.done, props.run!.total, 'photos')" />
			</div>
			<p v-else class="footer-status__line footer-status__line--second" data-step-hint>
				{{ props.next }}
			</p>
		</div>
		<div class="footer-status__action">
			<BusyButton
				v-if="running && !(props.run!.paused && props.run!.direct !== null)"
				:busyLabel="stoppingText()"
				:busy="props.run!.state === 'stopping'"
				v-bind="tip(t('honeycomb', 'Stop'))"
				@click="props.run!.stop()">
				{{ t('honeycomb', 'Stop') }}
			</BusyButton>
			<NcButton v-else-if="props.run !== null && props.run.direct !== null" v-bind="tip(props.run.direct.label)" @click="props.run.direct.run()">
				{{ props.run.direct.label }}
			</NcButton>
			<NcButton
				v-else-if="props.run !== null && props.run.left.length > 0"
				v-bind="tip(detailsText())"
				data-run-details
				@click="showDetails = true">
				{{ detailsText() }}
			</NcButton>
		</div>
		<RunDetails v-if="showDetails && props.run !== null" :run="props.run" @close="showDetails = false" />
	</div>
</template>

<style scoped>
/* Every part has a fixed height, so no state moves the footer (SELFOLDERS-004.14). */
.footer-status {
	--footer-line: 20px;
	--footer-lines: 2;

	display: grid;
	grid-template-columns: 20px minmax(0, 1fr) auto;
	align-items: center;
	gap: 8px;
	height: calc(2 * var(--footer-lines) * var(--footer-line));
}

.footer-status__line {
	display: -webkit-box;
	overflow: hidden;
	height: calc(var(--footer-lines) * var(--footer-line));
	margin: 0;
	line-height: var(--footer-line);
	-webkit-box-orient: vertical;
	-webkit-line-clamp: var(--footer-lines);
}

.footer-status__line--second {
	color: var(--color-text-maxcontrast);
}

.footer-status__line--bar {
	display: flex;
	align-items: center;
}

.footer-status__action {
	min-height: var(--default-clickable-area);
}

@media (min-width: 700px) {
	.footer-status {
		--footer-lines: 1;

		height: max(calc(2 * var(--footer-line)), var(--default-clickable-area));
	}
}
</style>
