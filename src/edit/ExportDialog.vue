<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, nextTick, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import AppIcon from '../components/AppIcon.vue'
import ProgressBar from '../components/ProgressBar.vue'
import EditGlyph from './EditGlyph.vue'
import ExportFrame from './ExportFrame.vue'
import ExportOptions from './ExportOptions.vue'
import { ENTER_KEY } from '../shared/dialog-keys.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { EXPORT_TARGET } from './export-target.ts'
import { downloadText, exportLeadText, exportText, loadingOriginalText, renderingText, savingCopyText, summaryText, uploadingText } from './export-text.ts'
import { EXPORT_STATE } from './use-export.ts'

const props = defineProps<{
	exporting: ReturnType<typeof useExport>
	/** Where the dialog opens. */
	container?: string | undefined
	/** Whether a finger points here, where a focused field would open the keyboard. */
	touch?: () => boolean
}>()

const { picture, state, target, hasEdit, summary, problem, nameProblem, isSlow, progress, uploaded, isSending, run, stop, background, retry, close } = props.exporting

const choices = useTemplateRef<InstanceType<typeof ExportOptions>>('choiceRows')
const actionButton = useTemplateRef<InstanceType<typeof NcButton>>('actionButton')
const percent = computed(() => Math.round((uploaded.value ?? 0) * WHOLE))
const isBusy = computed(() => isSending.value || state.value === EXPORT_STATE.LOADING || state.value === EXPORT_STATE.RENDERING)
const isFailed = computed(() => state.value === EXPORT_STATE.FAILED)
/** Why the action does nothing now, null while it can. */
const blocked = computed(() => (isSending.value ? (state.value === EXPORT_STATE.UPLOADING ? null : t('honeycomb', 'The copy is being saved')) : isFailed.value ? null : nameProblem.value ?? (state.value === EXPORT_STATE.READY ? null : t('honeycomb', 'The copy is not ready yet'))))
const actionTip = computed(() => {
	if (blocked.value !== null) {
		return tip(blocked.value)
	}
	if (isSending.value) {
		return tip(t('honeycomb', 'Stop the upload; nothing is saved'))
	}
	return isFailed.value ? tip(t('honeycomb', 'Start the export again')) : tip(t('honeycomb', 'Export the copy'), ENTER_KEY)
})

/** The word of the action: what ends the upload, starts again after a failure, or exports to the target. */
const actionText = computed(() => {
	if (isSending.value) {
		return t('honeycomb', 'Stop')
	}
	if (isFailed.value) {
		return t('honeycomb', 'Try again')
	}
	return target.value === EXPORT_TARGET.FOLDER ? exportText() : downloadText()
})

/** Exports, stops the upload, or starts again after a failure. */
function act() {
	if (state.value === EXPORT_STATE.UPLOADING) {
		stop()
	} else if (isFailed.value) {
		retry()
	} else if (blocked.value === null) {
		run()
	}
}

/** Exports by `Enter` in the name, once the copy is ready. */
function confirm() {
	if (!isFailed.value && !isSending.value && blocked.value === null) {
		run()
	}
}

// The rows are locked during the upload, so the focus goes to Stop.
watch(isSending, async (sending) => {
	if (sending) {
		await nextTick()
		const button: unknown = actionButton.value?.$el
		if (button instanceof HTMLElement) {
			button.focus()
		}
	}
})
</script>

<script lang="ts">
/** All of the copy, in percent. */
const WHOLE = 100
</script>

<template>
	<ExportFrame
		:exporting="props.exporting"
		:container="props.container"
		:sending="isSending"
		:busy="isBusy"
		:data-state="state"
		:firstFocus="() => choices?.nameField"
		v-bind="props.touch === undefined ? {} : { touch: props.touch }"
		@close="close">
		<template #lead>
			{{ exportLeadText(picture?.baseName ?? '', hasEdit) }}
		</template>
		<template #default="{ choose }">
			<ExportOptions
				ref="choiceRows"
				:exporting="props.exporting"
				@submit="confirm"
				@chooseFolder="choose"
				@dismiss="close" />
		</template>
		<template #summary>
			<p v-if="problem !== null" class="export-dialog__problem" role="alert">
				{{ problem }}
			</p>
			<p v-else class="export-dialog__line">
				<span>{{ summaryText(summary) }}</span>
				<template v-if="isSending">
					<span class="export-dialog__sending">{{ state === EXPORT_STATE.UPLOADING ? uploadingText() : savingCopyText() }}</span>
					<ProgressBar
						class="export-dialog__upload"
						size="full"
						:label="uploadingText()"
						:value="percent"
						:max="WHOLE"
						:valueText="t('honeycomb', '{percent} %', { percent: String(percent) })" />
				</template>
				<template v-else-if="isSlow">
					<ProgressBar
						v-if="state === EXPORT_STATE.LOADING"
						class="export-dialog__progress"
						:label="loadingOriginalText()"
						:indeterminate="progress === null"
						:value="progress?.loaded ?? 0"
						:max="progress?.total ?? 0" />
					<span v-else class="export-dialog__rendering"><NcLoadingIcon :size="16" />{{ renderingText() }}</span>
				</template>
			</p>
		</template>
		<template #leave>
			<NcButton
				v-if="isSending"
				key="background"
				class="export-dialog__background"
				variant="tertiary"
				v-bind="tip(t('honeycomb', 'Close this; a message says when the copy is saved'))"
				@click="background">
				{{ t('honeycomb', 'Run in background') }}
			</NcButton>
			<NcButton
				v-else
				key="cancel"
				class="export-dialog__cancel"
				variant="secondary"
				v-bind="tip(t('honeycomb', 'Close without exporting'))"
				@click="close">
				{{ t('honeycomb', 'Cancel') }}
			</NcButton>
		</template>
		<template #action>
			<NcButton
				ref="actionButton"
				class="export-dialog__action"
				:variant="isSending ? 'secondary' : 'primary'"
				:aria-disabled="blocked === null ? undefined : 'true'"
				v-bind="actionTip"
				@click="act">
				<template #icon>
					<AppIcon v-if="isSending" name="close" />
					<EditGlyph v-else name="export" />
				</template>
				{{ actionText }}
			</NcButton>
		</template>
	</ExportFrame>
</template>

<style scoped src="./export-dialog.css" />
