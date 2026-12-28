<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichWrite } from '../immich/immich-write.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import ImmichWritePlan from './ImmichWritePlan.vue'
import ModalPanel from './ModalPanel.vue'
import ProgressBar from './ProgressBar.vue'
import { blocksHint, checkingText, downText, failedText, resultText, skippedText, writeButtonText, writingText } from '../immich/immich-write-text.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The write's state on the opened connection (IMMICH-004.25). */
	write: ImmichWrite
}>()

/** Up to this many failed show a thumbnail each, more their number only (IMMICH-004.6). */
const FAILED_THUMBNAILS = 100

const step = computed(() => props.write.step.value)
const assets = computed(() => props.write.plan.value?.counts.assets ?? 0)
/** Why a plan without a change cannot be written; null when it can. */
const emptyPlan = computed(() => (assets.value === 0 ? t('honeycomb', 'Nothing to write') : null))
const progress = computed(() => {
	const shown = step.value
	if (shown.kind === 'checking') {
		return { label: checkingText(shown.progress), done: shown.progress?.done ?? 0, total: shown.progress?.total ?? 0 }
	}
	return shown.kind === 'writing' ? { label: writingText(shown.progress), done: shown.progress.done, total: shown.progress.total } : null
})
</script>

<template>
	<ModalPanel
		v-if="step.kind !== 'closed'"
		:title="t('honeycomb', 'Write to Immich')"
		:locked="step.kind === 'writing'"
		@close="props.write.close()">
		<div v-if="progress !== null" class="immich-write__progress" role="status">
			<p>{{ progress.label }}</p>
			<ProgressBar :label="progress.label" :value="progress.done" :max="progress.total" />
		</div>
		<NcNoteCard v-else-if="step.kind === 'down'" type="error">
			{{ downText() }}
		</NcNoteCard>
		<ImmichWritePlan
			v-else-if="step.kind === 'ready' && props.write.plan.value !== null"
			:plan="props.write.plan.value"
			:picksAsFavorites="props.write.picksAsFavorites.value"
			:ratingChoices="props.write.ratingChoices.value"
			:sharedChoices="props.write.sharedChoices.value"
			:thumbnailUrl="props.write.thumbnailUrl"
			@rejectAs="props.write.chooseRejectAs($event)"
			@rating="(assetId, choice) => props.write.chooseRating(assetId, choice)"
			@shared="(assetId, choice) => props.write.chooseShared(assetId, choice)" />
		<div v-else-if="step.kind === 'finished'" class="immich-write__result">
			<NcNoteCard :type="step.tally.failed === 0 ? 'success' : 'warning'">
				{{ resultText(step.tally) }}
			</NcNoteCard>
			<p v-if="step.tally.skipped > 0">
				{{ skippedText(step.tally.skipped) }}
			</p>
			<ul v-if="step.tally.failures.length > 0 && step.tally.failures.length <= FAILED_THUMBNAILS" class="immich-write__failed">
				<li v-for="failure in step.tally.failures" :key="failure.assetId">
					<img class="immich-write__thumbnail" alt="" :src="props.write.thumbnailUrl(failure.assetId)">
					<span>{{ failedText(failure.reason) }}</span>
				</li>
			</ul>
		</div>
		<template #actions>
			<template v-if="step.kind === 'finished'">
				<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="props.write.close()">
					{{ t('honeycomb', 'Close') }}
				</NcButton>
			</template>
			<template v-else>
				<p v-if="step.kind === 'ready'" class="immich-write__hint">
					{{ blocksHint(assets) }}
				</p>
				<NcButton variant="tertiary" v-bind="blockedTip(t('honeycomb', 'Cancel'), step.kind === 'writing' ? t('honeycomb', 'Still writing') : null)" @click="props.write.close()">
					{{ t('honeycomb', 'Cancel') }}
				</NcButton>
				<NcButton variant="primary" v-bind="blockedTip(writeButtonText(assets), step.kind === 'ready' ? emptyPlan : t('honeycomb', 'Still running'))" @click="props.write.write()">
					{{ writeButtonText(assets) }}
				</NcButton>
			</template>
		</template>
	</ModalPanel>
</template>

<style scoped>
.immich-write__progress p,
.immich-write__hint {
	color: var(--color-text-maxcontrast);
}

.immich-write__hint {
	flex: 1 1 100%;
	margin: 0;
}

.immich-write__failed li {
	display: grid;
	grid-template-columns: 48px 1fr;
	gap: calc(2 * var(--default-grid-baseline));
	align-items: center;
}

.immich-write__thumbnail {
	width: 48px;
	height: 48px;
	border-radius: var(--border-radius);
	object-fit: cover;
}
</style>
