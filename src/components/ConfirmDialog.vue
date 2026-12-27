<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SendProgress } from '../logic/request-chunks.ts'

import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import ModalPanel from './ModalPanel.vue'
import ProgressBar from './ProgressBar.vue'
import { countOfText } from '../shared/feedback-text.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The dialog's heading. */
	title: string
	/** What the confirm button does, e.g. "Cull 3 folders". */
	confirmLabel: string
	/** The widest label the confirm button can take; it reserves the room, so a changed count moves nothing. */
	confirmWidest?: string | undefined
	/** Why the confirm cannot run yet, said in its tooltip; null when it can (APP-002.14). */
	confirmBlocked?: string | null
	/** The confirm's gerund label while its work runs; it is busy and takes no press then (APP-005.2). */
	busyLabel?: string | undefined
	/** Whether the footer has *Back*. */
	back?: boolean
	/** Whether the footer has *Cancel*; without it the dialog cannot be closed either, e.g. during a send. */
	cancel?: boolean
	/** The *Back* button's label, *Back* by default. */
	backLabel?: string
	/** The *Cancel* button's label, *Cancel* by default. */
	cancelLabel?: string
	/** Escape closes it as *Cancel* does, with no *Cancel* button. */
	closable?: boolean
	/** A large dialog, for a grid or a file list. */
	wide?: boolean
	/** The confirm button warns, for an action that removes files. */
	danger?: boolean
	/** The focus starts on *Cancel*, for a confirm that cannot be undone. */
	focusCancel?: boolean
	/** The confirm button is secondary, where the dialog's body holds the primary action. */
	secondary?: boolean
	/** Where the dialog opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
	/** How many photos a running send has sent, shown in the footer (ADR 0029). */
	progress?: SendProgress | null | undefined
}>()

const emit = defineEmits<{
	back: []
	cancel: []
	confirm: []
}>()

/** "50 of 120 photos": done of all (APP-005.7). */
const progressText = computed(() => (props.progress ? countOfText(props.progress.done, props.progress.total, 'photos') : ''))

const isBusy = computed(() => props.busyLabel !== undefined)
const shownLabel = computed(() => props.busyLabel ?? props.confirmLabel)

const cancelButton = useTemplateRef<InstanceType<typeof NcButton>>('cancelButton')

/** Focuses *Cancel* once the modal is mounted; its focus trap keeps a focus already inside it. */
async function focusCancelButton(): Promise<void> {
	await nextTick()
	const button = cancelButton.value?.$el as HTMLElement | undefined
	button?.focus()
}

onMounted(async () => {
	if (props.focusCancel) {
		await focusCancelButton()
	}
})
// A later step of the same dialog may ask for the focus too (DELETE-005.9).
watch(() => props.focusCancel, async (focus) => {
	if (focus) {
		await focusCancelButton()
	}
})
</script>

<template>
	<ModalPanel
		class="confirm-dialog"
		:title="props.title"
		:locked="!props.cancel"
		:container="props.container"
		:size="props.wide ? 'large' : 'normal'"
		@close="emit('cancel')"
		@keydown.esc="props.closable && !props.cancel && emit('cancel')">
		<slot />
		<template #actions>
			<span v-if="props.progress" class="confirm-dialog__progress">
				<ProgressBar
					:label="progressText"
					:value="props.progress.done"
					:max="props.progress.total"
					:valueText="progressText" />
				{{ progressText }}
			</span>
			<!-- A further action before the dialog's own buttons, e.g. a link to another page. -->
			<slot name="actions" />
			<NcButton
				v-if="props.back"
				variant="tertiary"
				v-bind="tip(props.backLabel ?? t('honeycomb', 'Back'))"
				@click="emit('back')">
				{{ props.backLabel ?? t('honeycomb', 'Back') }}
			</NcButton>
			<NcButton
				v-if="props.cancel"
				ref="cancelButton"
				variant="tertiary"
				v-bind="tip(props.cancelLabel ?? t('honeycomb', 'Cancel'))"
				@click="emit('cancel')">
				{{ props.cancelLabel ?? t('honeycomb', 'Cancel') }}
			</NcButton>
			<NcButton
				:class="{ 'confirm-dialog__confirm--danger': props.danger }"
				:variant="props.danger ? 'error' : props.secondary ? 'secondary' : 'primary'"
				v-bind="blockedTip(shownLabel, props.confirmBlocked)"
				:aria-busy="isBusy || undefined"
				@click="isBusy || emit('confirm')">
				<template v-if="isBusy" #icon>
					<NcLoadingIcon :size="20" />
				</template>
				<span class="confirm-dialog__label" :data-widest="props.confirmWidest">{{ shownLabel }}</span>
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.confirm-dialog__label {
	display: inline-grid;
	justify-items: center;
	font-variant-numeric: tabular-nums;
}

.confirm-dialog__label::after {
	content: attr(data-widest);
	height: 0;
	overflow: hidden;
	visibility: hidden;
}

/* Solid, so an enabled destructive button never reads as a disabled, pale one (DELETE-002.36). */
.confirm-dialog__confirm--danger:not([aria-disabled='true']) {
	background-color: var(--color-element-error, var(--color-error));
	color: var(--color-primary-element-text, #fff);
}

.confirm-dialog__confirm--danger:not([aria-disabled='true']):hover {
	background-color: var(--color-error-hover, var(--color-error));
}

.confirm-dialog__progress {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	margin-inline-end: auto;
	color: var(--color-text-maxcontrast);
}
</style>

<style>
/* Unscoped: the panel is teleported out of this component; the mockup's phone breakpoint. */
@media only screen and (max-width: 520px) {
	.confirm-dialog.modal-mask .confirm-dialog__progress {
		flex-basis: 100%;
	}
}
</style>
