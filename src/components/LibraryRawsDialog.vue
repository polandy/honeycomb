<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RejectScope } from '../logic/library-rejects.ts'
import type { LibraryRawsFlow } from '../trash/library-raws-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import RawsReviewStep from './RawsReviewStep.vue'
import RawsTableStep from './RawsTableStep.vue'
import { RAWS_SCOPE } from '../logic/library-raws.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatFileSize, formatNumber, n, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'
import { RAWS_STEP } from '../trash/library-raws-flow.ts'
import { continueRawsText, rawsLeftOutText, removeRawsOfText } from '../trash/raws-text.ts'
import { trashBinNote } from '../trash/trash-text.ts'

const props = defineProps<{
	/** The flow of *RAWs…* and *Remove RAWs…* (DELETE-006). */
	flow: LibraryRawsFlow
}>()

const step = computed(() => props.flow.step.value)
const summary = computed(() => props.flow.summary.value)

/** The scopes the flow was opened with: the shown level and the whole library. */
const scopes = computed(() => {
	const level = props.flow.opened.value?.level ?? null
	const offered: { scope: RejectScope, label: string }[] = []
	if (level !== null) {
		offered.push({ scope: RAWS_SCOPE.level, label: t('honeycomb', '{name} and subfolders', { name: level.name }) })
	}
	offered.push({ scope: RAWS_SCOPE.library, label: t('honeycomb', 'Whole library') })
	return offered
})
const stats = computed(() => [
	{ value: formatNumber(summary.value.photos), label: n('honeycomb', 'RAW', 'RAWs', summary.value.photos) },
	{ value: formatNumber(summary.value.files), label: n('honeycomb', 'file', 'files', summary.value.files) },
	{ value: formatFileSize(summary.value.bytes), label: t('honeycomb', 'freed later') },
])
const left = computed(() => props.flow.choice.value.left.map((folder) => `${folder.path.slice(folder.path.lastIndexOf('/') + 1)} (${rawsLeftOutText(folder.why)})`).join(', '))

/** The footer of each step: its confirm, whether it has *Back* and *Cancel*, and whether it warns. */
const footer = computed(() => {
	const flow = props.flow
	const photos = summary.value.photos
	const running = t('honeycomb', 'Still running')
	const noRaws = t('honeycomb', 'No RAW to remove')
	const unready = photos === 0 ? noRaws : t('honeycomb', 'Type the word above first')
	const removeBlocked = flow.canRemove.value ? null : flow.busy.value ? running : unready
	switch (step.value) {
		case RAWS_STEP.failed:
			return { confirmLabel: t('honeycomb', 'Try again'), cancel: true }
		case RAWS_STEP.scope:
			return { confirmLabel: t('honeycomb', 'Continue'), confirmBlocked: flow.scopePhotos(flow.scope.value) === 0 ? noRaws : null, cancel: true }
		case RAWS_STEP.table:
			return { confirmLabel: continueRawsText(photos), confirmBlocked: flow.busy.value ? running : photos === 0 ? noRaws : null, back: true, cancel: true, wide: true }
		case RAWS_STEP.review:
			return flow.single.value
				? { confirmLabel: removeRawsOfText(photos), confirmBlocked: removeBlocked, cancel: true, wide: true, danger: true, focusCancel: true }
				: { confirmLabel: t('honeycomb', 'Back to the folders'), confirmBlocked: flow.busy.value ? running : null, wide: true }
		case RAWS_STEP.summary:
			return { confirmLabel: removeRawsOfText(photos), confirmBlocked: removeBlocked, back: true, cancel: true, danger: true, focusCancel: true }
		default:
			return { confirmLabel: t('honeycomb', 'Continue'), confirmBlocked: t('honeycomb', 'Listing the RAWs…'), cancel: true }
	}
})

/** Runs the step's confirm action. */
function confirm(): void {
	const flow = props.flow
	const actions: Partial<Record<typeof step.value, () => unknown>> = {
		failed: flow.retry,
		scope: flow.toTable,
		table: flow.toSummary,
		review: flow.single.value ? flow.remove : flow.toTable,
		summary: flow.remove,
	}
	const action = actions[step.value]
	if (action !== undefined) {
		fireAndLog(Promise.resolve(action()), 'Could not go on with Remove RAWs')
	}
}
</script>

<template>
	<ConfirmDialog
		v-if="step !== 'closed'"
		:title="props.flow.single.value ? t('honeycomb', 'RAWs of {name}', { name: props.flow.opened.value?.folder?.name ?? '' }) : t('honeycomb', 'Remove RAWs')"
		v-bind="footer"
		@confirm="confirm"
		@back="props.flow.back()"
		@cancel="props.flow.close()">
		<p v-if="step === 'loading'">
			{{ t('honeycomb', 'Listing the RAWs…') }}
		</p>
		<p v-else-if="step === 'failed'">
			{{ t('honeycomb', 'Could not list the RAWs.') }}
		</p>
		<div v-else-if="step === 'scope'" class="raws-dialog">
			<h3>{{ t('honeycomb', 'Which RAWs?') }}</h3>
			<fieldset class="raws-dialog__choices" :aria-label="t('honeycomb', 'Scope')">
				<NcCheckboxRadioSwitch
					v-for="item in scopes"
					:key="item.scope"
					type="radio"
					name="raws-scope"
					:value="item.scope"
					:modelValue="props.flow.scope.value"
					:description="n('honeycomb', '{count} RAW', '{count} RAWs', props.flow.scopePhotos(item.scope), { count: formatNumber(props.flow.scopePhotos(item.scope)) })"
					v-bind="tip(item.label)"
					@update:modelValue="props.flow.chooseScope(item.scope)">
					{{ item.label }}
				</NcCheckboxRadioSwitch>
			</fieldset>
			<NcCheckboxRadioSwitch
				type="switch"
				:modelValue="props.flow.includeShared.value"
				v-bind="tip(t('honeycomb', 'Include folders shared by you'))"
				@update:modelValue="props.flow.setIncludeShared">
				{{ t('honeycomb', 'Include folders shared by you') }}
			</NcCheckboxRadioSwitch>
			<NcCheckboxRadioSwitch type="switch" :modelValue="true" v-bind="blockedTip(t('honeycomb', 'Only folders marked done'), t('honeycomb', 'Other folders are still being culled'))">
				{{ t('honeycomb', 'Only folders marked done') }}
			</NcCheckboxRadioSwitch>
			<p v-if="props.flow.truncated.value" class="raws-dialog__note">
				{{ t('honeycomb', 'Only the first RAWs are listed; remove again for the rest.') }}
			</p>
		</div>
		<RawsTableStep v-else-if="step === 'table'" :flow="props.flow" />
		<RawsReviewStep v-else-if="step === 'review'" :flow="props.flow" />
		<div v-else-if="step === 'summary'" class="raws-dialog">
			<h3>{{ t('honeycomb', 'Move the RAWs to the trash bin?') }}</h3>
			<DeleteStats :stats="stats" />
			<p>{{ t('honeycomb', 'The JPEGs, their decisions and every photo marked Keep RAW stay. Rejected photos and RAW-only photos are not touched.') }}</p>
			<p v-if="left !== ''">
				{{ t('honeycomb', 'Not touched: {folders}', { folders: left }) }}
			</p>
			<p class="raws-dialog__note">
				{{ trashBinNote() }}
			</p>
			<label v-if="props.flow.typedNeeded.value" class="raws-dialog__typed">
				{{ t('honeycomb', 'Type remove to confirm') }}
				<input
					type="text"
					autocomplete="off"
					autocapitalize="none"
					autocorrect="off"
					spellcheck="false"
					:value="props.flow.typed.value"
					@input="props.flow.setTyped(($event.target as HTMLInputElement).value)">
			</label>
		</div>
		<template v-if="step === 'review' && props.flow.single.value" #actions>
			<NcButton variant="tertiary" v-bind="blockedTip(t('honeycomb', 'Keep all RAWs'), props.flow.busy.value ? t('honeycomb', 'Still running') : null)" @click="fireAndLog(props.flow.keepAll(), 'Could not keep the RAWs')">
				{{ t('honeycomb', 'Keep all RAWs') }}
			</NcButton>
		</template>
	</ConfirmDialog>
</template>

<style scoped>
.raws-dialog__choices {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	border: 0;
	padding: 0;
}

.raws-dialog__note {
	color: var(--color-text-maxcontrast);
}

.raws-dialog__typed {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
}
</style>
