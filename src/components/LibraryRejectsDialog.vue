<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from './ConfirmDialog.vue'
import RejectsResultStep from './RejectsResultStep.vue'
import RejectsReviewStep from './RejectsReviewStep.vue'
import RejectsScopeStep from './RejectsScopeStep.vue'
import RejectsSummaryStep from './RejectsSummaryStep.vue'
import { stoppingText } from '../shared/feedback-text.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { continueDeleteText, moveFilesText, permanentTitleText } from '../trash/rejects-text.ts'

const props = defineProps<{
	/** The flow of *Delete rejected…* (DELETE-005). */
	flow: LibraryRejectsFlow
}>()

const step = computed(() => props.flow.step.value)

/** The footer of each step: its confirm, whether it has *Back* and *Cancel*, and whether *Cancel* has the focus. */
const footer = computed(() => {
	const flow = props.flow
	switch (step.value) {
		case 'failed':
			return { confirmLabel: t('honeycomb', 'Try again'), cancel: true }
		case 'review':
			return { confirmLabel: continueDeleteText(flow.summary.value.photos), confirmDisabled: flow.saving.value || flow.summary.value.photos === 0, back: true, cancel: true, wide: true }
		case 'summary':
			return { confirmLabel: moveFilesText(flow.summary.value.files), confirmDisabled: !flow.canMove.value, back: true, backLabel: t('honeycomb', 'Back to review'), cancel: true, danger: true, focusCancel: true }
		case 'running':
			return { confirmLabel: flow.stopping.value ? stoppingText() : t('honeycomb', 'Stop'), confirmDisabled: flow.stopping.value, secondary: true, progress: flow.progress.value }
		case 'permanent':
			return { confirmLabel: t('honeycomb', 'Delete permanently'), cancel: true, danger: true, focusCancel: true }
		case 'result':
			return { confirmLabel: t('honeycomb', 'Close') }
		case 'scope':
			return { confirmLabel: t('honeycomb', 'Continue'), confirmDisabled: flow.scopePhotos(flow.scope.value) === 0, cancel: true }
		default:
			return { confirmLabel: t('honeycomb', 'Continue'), confirmDisabled: true, cancel: true }
	}
})

function confirm(): void {
	const flow = props.flow
	const actions: Partial<Record<typeof step.value, () => unknown>> = {
		failed: flow.retry,
		scope: flow.toReview,
		review: flow.toSummary,
		summary: flow.move,
		running: flow.stop,
		permanent: flow.confirmPermanent,
		result: flow.done,
	}
	void actions[step.value]?.()
}

function cancel(): void {
	if (step.value === 'permanent') {
		props.flow.skipPermanent()
	} else {
		props.flow.close()
	}
}
</script>

<template>
	<!-- Keyed by step, so each step mounts afresh and a summary's Cancel takes the focus (DELETE-005.10). -->
	<ConfirmDialog
		v-if="step !== 'closed'"
		:key="step"
		:title="t('honeycomb', 'Delete rejected photos')"
		v-bind="footer"
		@confirm="confirm"
		@back="props.flow.back()"
		@cancel="cancel">
		<p v-if="step === 'loading'">
			{{ t('honeycomb', 'Listing the rejected photos…') }}
		</p>
		<p v-else-if="step === 'failed'">
			{{ t('honeycomb', 'Could not list the rejected photos.') }}
		</p>
		<RejectsScopeStep v-else-if="step === 'scope'" :flow="props.flow" />
		<RejectsReviewStep v-else-if="step === 'review'" :flow="props.flow" />
		<RejectsSummaryStep v-else-if="step === 'summary'" :flow="props.flow" />
		<div v-else-if="step === 'running'">
			<h3>{{ t('honeycomb', 'Moving to the trash bin') }}</h3>
			<p>{{ t('honeycomb', 'Stop ends the run after the request on its way; what moved stays in the trash bin.') }}</p>
		</div>
		<div v-else-if="step === 'permanent'">
			<h3>{{ permanentTitleText(props.flow.unkept.value.length) }}</h3>
			<p>{{ t('honeycomb', 'The trash bin would not keep these files. Delete them permanently, or cancel to leave them in place.') }}</p>
			<ul :aria-label="t('honeycomb', 'Files deleted permanently')">
				<li v-for="(file, index) in props.flow.unkept.value" :key="index">
					<strong>{{ file.name }}</strong> {{ file.reason }}
				</li>
			</ul>
		</div>
		<RejectsResultStep v-else-if="step === 'result'" :flow="props.flow" />
		<template v-if="step === 'result' && props.flow.result.value.moved > 0" #actions>
			<NcButton variant="secondary" @click="props.flow.restore()">
				{{ t('honeycomb', 'Restore {count}', { count: formatNumber(props.flow.result.value.moved) }) }}
			</NcButton>
		</template>
	</ConfirmDialog>
</template>
