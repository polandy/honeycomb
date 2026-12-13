<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicatesCleanup } from '../duplicates/duplicates-cleanup.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import RunProgress from './RunProgress.vue'
import { movedText, outcomeText, problemText, progressText, reportText, restoredText } from '../duplicates/cleanup-text.ts'
import { keeperName } from '../logic/duplicates.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The cleanup job of the app shell (DUPLICATES-006). */
	cleanup: DuplicatesCleanup
}>()

const phase = computed(() => props.cleanup.phase.value)
const report = computed(() => props.cleanup.report.value)
const running = computed(() => phase.value === 'running' || phase.value === 'stopping')
const ended = computed(() => phase.value === 'done' || phase.value === 'partial' || phase.value === 'stopped' || phase.value === 'failed')
const retryable = computed(() => report.value.skipped.some((result) => result.outcome === 'mergeFailed' || result.outcome === 'failed'))
/** The skipped groups by the name of their kept copy, with why. */
const skipped = computed(() => report.value.skipped.map((result) => ({
	id: result.removal.group.id,
	name: keeperName({ ...result.removal.group, keeper: result.removal.keeper }) ?? result.removal.group.id,
	why: outcomeText(result.outcome),
})))
</script>

<template>
	<section class="duplicates-cleanup" data-duplicates-cleanup>
		<RunProgress
			v-if="running"
			:label="t('honeycomb', 'Moving to trash')"
			:state="phase === 'stopping' ? 'stopping' : 'running'"
			:done="props.cleanup.results.value.length"
			:total="props.cleanup.total.value"
			unit="groups"
			:text="progressText(props.cleanup.results.value.length, props.cleanup.total.value)"
			stoppable
			@stop="props.cleanup.stop()" />
		<p v-else-if="phase === 'restoring'" role="status">
			{{ t('honeycomb', 'Restoring from the trash bin…') }}
		</p>
		<template v-else>
			<p role="status" data-cleanup-report>
				<template v-if="phase === 'restored'">
					{{ restoredText(props.cleanup.restored.value) }}
				</template>
				<template v-else>
					{{ movedText(report.copies) }} {{ reportText(report) }}
				</template>
			</p>
			<NcNoteCard v-if="props.cleanup.problem.value !== null" type="error">
				{{ problemText(props.cleanup.problem.value) }}
			</NcNoteCard>
			<ul v-if="phase !== 'restored' && skipped.length > 0" class="duplicates-cleanup__skipped" data-cleanup-skipped>
				<li v-for="each in skipped" :key="each.id">
					{{ each.name }}: {{ each.why }}
				</li>
			</ul>
			<div class="duplicates-cleanup__actions">
				<BusyButton
					v-if="ended && report.restorable.length > 0"
					:busyLabel="t('honeycomb', 'Restoring…')"
					:action="props.cleanup.restore">
					{{ t('honeycomb', 'Restore all') }}
				</BusyButton>
				<BusyButton v-if="ended && retryable" :busyLabel="t('honeycomb', 'Trying again…')" :action="props.cleanup.retry">
					{{ t('honeycomb', 'Try again') }}
				</BusyButton>
				<NcButton variant="tertiary" @click="props.cleanup.dismiss()">
					{{ t('honeycomb', 'Close') }}
				</NcButton>
			</div>
		</template>
	</section>
</template>

<style scoped>
.duplicates-cleanup {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.duplicates-cleanup p {
	margin: 0;
}

.duplicates-cleanup__skipped {
	margin: 0;
	padding-inline-start: calc(4 * var(--default-grid-baseline));
}

.duplicates-cleanup__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
