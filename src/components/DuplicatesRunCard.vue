<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesRun } from '../duplicates/duplicates-run.ts'

import { computed } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import RunProgress from './RunProgress.vue'
import { phaseText, runLine } from '../duplicates/duplicates-text.ts'
import { runGoesOn } from '../logic/duplicates.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	duplicates: DuplicatesRun
	/** Whether the user has library roots, which a scan needs. */
	hasRoots: boolean
}>()

const run = computed(() => props.duplicates.run.value)
const running = computed(() => runGoesOn(run.value))
const problemText = computed(() => {
	switch (props.duplicates.problem.value) {
		case 'start':
			return t('honeycomb', 'Could not start the scan. Try again.')
		case 'stop':
			return t('honeycomb', 'Could not stop the scan. Try again.')
		case 'load':
			return t('honeycomb', 'Could not load the duplicates. Try again.')
		case 'dismiss':
		case null:
			return ''
	}
})
</script>

<template>
	<section class="duplicates-run" data-duplicates-run>
		<NcNoteCard v-if="!props.hasRoots" type="info">
			{{ t('honeycomb', 'Choose a library root in the settings to look for duplicates.') }}
		</NcNoteCard>
		<NcNoteCard v-if="problemText !== ''" type="error">
			{{ problemText }}
		</NcNoteCard>
		<template v-if="run !== null && running">
			<RunProgress
				:label="t('honeycomb', 'Hashing the library')"
				state="running"
				:done="run.done"
				:total="run.total"
				unit="photos"
				:text="runLine(run.done, run.total)"
				stoppable
				@stop="props.duplicates.stop()" />
			<ul class="duplicates-run__phases" data-run-phases>
				<li v-for="phase in run.phases" :key="phase.phase">
					{{ phaseText(phase.phase, phase.done, phase.total) }}
				</li>
			</ul>
			<p class="duplicates-run__facts">
				{{ t('honeycomb', 'Groups so far: {count}', { count: formatNumber(props.duplicates.groups.value.length) }) }}
			</p>
			<p class="duplicates-run__facts">
				{{ t('honeycomb', 'The first run can take hours. You can leave this page; the job goes on on the server.') }}
			</p>
		</template>
		<BusyButton
			v-else-if="props.hasRoots && run !== null"
			variant="primary"
			:busyLabel="t('honeycomb', 'Starting…')"
			:action="props.duplicates.start"
			v-bind="tip(run.done > 0 ? t('honeycomb', 'Scan again') : t('honeycomb', 'Scan library'))">
			{{ run.done > 0 ? t('honeycomb', 'Scan again') : t('honeycomb', 'Scan library') }}
		</BusyButton>
	</section>
</template>

<style scoped>
.duplicates-run {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.duplicates-run__phases {
	margin: 0;
	padding-inline-start: calc(4 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}

.duplicates-run__facts {
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
