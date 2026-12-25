<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import ModalPanel from '../components/ModalPanel.vue'
import ProgressBar from '../components/ProgressBar.vue'
import EditGlyph from './EditGlyph.vue'
import ExportOptions from './ExportOptions.vue'
import { ENTER_KEY } from '../shared/dialog-keys.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { downloadText, exportLeadText, exportText, loadingOriginalText, renderingText, summaryText } from './export-text.ts'
import { useFirstFocus } from './first-focus.ts'
import { EXPORT_STATE } from './use-export.ts'

const props = withDefaults(defineProps<{
	exporting: ReturnType<typeof useExport>
	/** Where the dialog opens. */
	container?: string | undefined
	/** Whether a finger points here, where a focused field would open the keyboard. */
	touch?: () => boolean
}>(), { container: undefined, touch: () => window.matchMedia(COARSE_POINTER).matches })

const { picture, state, hasEdit, summary, problem, nameProblem, isSlow, progress, run, retry, close } = props.exporting

const lead = useTemplateRef<HTMLElement>('leadText')
const choices = useTemplateRef<InstanceType<typeof ExportOptions>>('choiceRows')
const isBusy = computed(() => state.value === EXPORT_STATE.LOADING || state.value === EXPORT_STATE.RENDERING)
const isFailed = computed(() => state.value === EXPORT_STATE.FAILED)
/** Why nothing can be exported now, null while it can. */
const blocked = computed(() => (isFailed.value ? null : nameProblem.value ?? (state.value === EXPORT_STATE.READY ? null : t('honeycomb', 'The copy is not ready yet'))))
const actionTip = computed(() => {
	if (blocked.value !== null) {
		return tip(blocked.value)
	}
	return isFailed.value ? tip(t('honeycomb', 'Start the export again')) : tip(t('honeycomb', 'Export the copy'), ENTER_KEY)
})

/** Exports, or starts again after a failure. */
function act() {
	if (isFailed.value) {
		retry()
	} else if (blocked.value === null) {
		run()
	}
}

/** Exports by `Enter` in the name, once the copy is ready. */
function confirm() {
	if (!isFailed.value && blocked.value === null) {
		run()
	}
}

/** The dialog's own heading, which Nextcloud renders. */
function heading(): HTMLElement | null {
	const title = lead.value?.closest('[role="dialog"]')?.querySelector<HTMLElement>('h2') ?? null
	title?.setAttribute('tabindex', '-1')
	return title
}
const isTouch = props.touch()
const firstFocus = useFirstFocus(() => (isTouch ? heading() : choices.value?.nameField))
</script>

<script lang="ts">
/** A finger, not a mouse. */
const COARSE_POINTER = '(pointer: coarse)'
</script>

<template>
	<ModalPanel
		class="export-dialog"
		size="normal"
		:title="exportText()"
		:container="props.container"
		:data-state="state"
		v-bind="firstFocus"
		@close="close">
		<p ref="leadText" class="export-dialog__lead">
			{{ exportLeadText(picture?.baseName ?? '', hasEdit) }}
		</p>
		<ExportOptions
			ref="choiceRows"
			:exporting="props.exporting"
			@submit="confirm"
			@dismiss="close" />
		<div class="export-dialog__summary" :aria-busy="isBusy ? 'true' : undefined">
			<p v-if="problem !== null" class="export-dialog__problem" role="alert">
				{{ problem }}
			</p>
			<p v-else class="export-dialog__line">
				<span>{{ summaryText(summary) }}</span>
				<template v-if="isSlow">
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
		</div>
		<template #actions>
			<NcButton
				class="export-dialog__cancel"
				variant="secondary"
				v-bind="tip(t('honeycomb', 'Close without exporting'))"
				@click="close">
				{{ t('honeycomb', 'Cancel') }}
			</NcButton>
			<NcButton
				class="export-dialog__action"
				variant="primary"
				:aria-disabled="blocked === null ? undefined : 'true'"
				v-bind="actionTip"
				@click="act">
				<template #icon>
					<EditGlyph name="export" />
				</template>
				{{ isFailed ? t('honeycomb', 'Try again') : downloadText() }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
/* Two lines at every width, so the rows never move with what the edit's read tells. */
.export-dialog__lead {
	min-height: 2.8em;
	margin: 0 0 calc(var(--default-grid-baseline) * 3);
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
	line-height: 1.4;
	overflow-wrap: anywhere;
}

/* Two lines as well, for the message of a failure. */
.export-dialog__summary {
	display: flex;
	align-items: center;
	box-sizing: border-box;
	min-height: calc(2.8em + var(--default-grid-baseline) * 4);
	margin-block: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 2);
	padding: calc(var(--default-grid-baseline) * 2) calc(var(--default-grid-baseline) * 3);
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
	line-height: 1.4;
}

.export-dialog__line,
.export-dialog__problem {
	width: 100%;
	margin: 0;
}

.export-dialog__line {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	column-gap: calc(var(--default-grid-baseline) * 3);
	font-variant-numeric: tabular-nums;
}

.export-dialog__problem {
	color: var(--color-error-text);
}

.export-dialog__rendering {
	display: inline-flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	color: var(--color-text-maxcontrast);
}

/* As wide with either word, so Cancel stays where it is. */
.export-dialog__action {
	min-width: calc(var(--default-grid-baseline) * 32);
}

.export-dialog__action[aria-disabled='true'] {
	opacity: .5;
}
</style>

<style>
/* Unscoped: NcModal teleports the panel. It opens over the dark stage in every theme, so its fields and tonal buttons are the stage's as in Edit. */
.export-dialog.modal-mask {
	--color-border-maxcontrast: var(--honeycomb-stage-border-strong);
	--color-primary-element-light: var(--honeycomb-stage-tonal);
	--color-primary-element-light-hover: var(--honeycomb-stage-tonal-hover);
	--color-primary-element-light-text: var(--honeycomb-stage-tonal-text);
}

/* The heading takes the focus only so that no keyboard opens; it is no control. */
.export-dialog.modal-mask h2:focus-visible {
	outline: none;
	box-shadow: none;
}

.export-dialog.modal-mask .modal-container {
	width: 480px;
}

@media only screen and (max-width: 520px) {
	.export-dialog.modal-mask .dialog__actions {
		flex-direction: column;
		align-items: stretch;
	}

	.export-dialog.modal-mask .dialog__actions .button-vue {
		width: 100%;
	}
}
</style>
