<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibraryRejectsFlow } from '../trash/library-rejects-flow.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import RejectsReviewStep from './RejectsReviewStep.vue'
import RejectsScopeStep from './RejectsScopeStep.vue'
import RejectsSummaryStep from './RejectsSummaryStep.vue'
import { t } from '../shared/l10n.ts'
import { continueDeleteText, moveFilesText } from '../trash/rejects-text.ts'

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
			return { confirmLabel: continueDeleteText(flow.summary.value.photos), confirmBlocked: flow.saving.value ? t('honeycomb', 'Saving…') : flow.summary.value.photos === 0 ? t('honeycomb', 'No rejected photos') : null, back: true, cancel: true, wide: true }
		case 'summary':
			return { confirmLabel: moveFilesText(flow.summary.value.files), confirmBlocked: flow.canMove.value ? null : flow.summary.value.photos === 0 ? t('honeycomb', 'No rejected photos') : t('honeycomb', 'Type the word above first'), back: true, backLabel: t('honeycomb', 'Back to review'), cancel: true, danger: true, focusCancel: true }
		case 'scope':
			return { confirmLabel: t('honeycomb', 'Continue'), confirmBlocked: flow.scopePhotos(flow.scope.value) === 0 ? t('honeycomb', 'No rejected photos') : null, cancel: true }
		default:
			return { confirmLabel: t('honeycomb', 'Continue'), confirmBlocked: t('honeycomb', 'Listing the rejected photos…'), cancel: true }
	}
})

/** Runs the step's confirm action. */
function confirm(): void {
	const flow = props.flow
	const actions: Partial<Record<typeof step.value, () => unknown>> = {
		failed: flow.retry,
		scope: flow.toReview,
		review: flow.toSummary,
		summary: flow.move,
	}
	void actions[step.value]?.()
}

</script>

<template>
	<ConfirmDialog
		v-if="step !== 'closed'"
		:title="t('honeycomb', 'Delete rejected photos')"
		v-bind="footer"
		@confirm="confirm"
		@back="props.flow.back()"
		@cancel="props.flow.close()">
		<p v-if="step === 'loading'">
			{{ t('honeycomb', 'Listing the rejected photos…') }}
		</p>
		<p v-else-if="step === 'failed'">
			{{ t('honeycomb', 'Could not list the rejected photos.') }}
		</p>
		<RejectsScopeStep v-else-if="step === 'scope'" :flow="props.flow" />
		<RejectsReviewStep v-else-if="step === 'review'" :flow="props.flow" />
		<RejectsSummaryStep v-else-if="step === 'summary'" :flow="props.flow" />
	</ConfirmDialog>
</template>
