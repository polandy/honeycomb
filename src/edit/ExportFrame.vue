<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from '../components/ModalPanel.vue'
import ExportFolderPicker from './ExportFolderPicker.vue'
import { COARSE_POINTER } from '../logic/action-overflow.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { exportText } from './export-text.ts'
import { useFirstFocus } from './first-focus.ts'

const props = withDefaults(defineProps<{
	/** The export whose folder is chosen here. */
	exporting: Pick<ReturnType<typeof useExport>, 'folder' | 'folders' | 'setFolder'>
	/** What the focus starts on with a mouse; with a finger it is the heading. */
	firstFocus: () => HTMLElement | null | undefined
	/** Whether the choices are locked, as the copy is sent. */
	sending?: boolean
	/** Whether the summary waits for something. */
	busy?: boolean
	/** Where the dialog opens; over the page by default. */
	container?: string | undefined
	/** Whether a finger points here, where a focused field would open the keyboard. */
	touch?: () => boolean
}>(), { container: undefined, touch: () => window.matchMedia(COARSE_POINTER).matches })

const emit = defineEmits<{
	/** The person closed the dialog. */
	close: []
}>()

defineSlots<{
	/** What the dialog makes, in two lines. */
	lead: () => unknown
	/** The rows; `choose` shows the folder tree in their place. */
	default: (slot: { choose: () => void }) => unknown
	summary: () => unknown
	/** The button that leaves the dialog. */
	leave: () => unknown
	action: () => unknown
}>()

const SHOW_ROWS = 'show the rows of the export'

const lead = useTemplateRef<HTMLElement>('leadText')
const rows = useTemplateRef<HTMLElement>('rowArea')
/** Whether the folder tree is shown in place of the rows. */
const isChoosing = ref(false)
const onStage = computed(() => props.container !== undefined)

/** Shows the rows again, with the focus where it came from. */
async function back() {
	isChoosing.value = false
	await nextTick()
	rows.value?.querySelector<HTMLElement>('.export-folder__choose')?.focus()
}

/** Leaves the folder tree by Escape; the panel is locked then, as it would close before the tree hears the key. */
function onEscape(event: KeyboardEvent) {
	if (isChoosing.value) {
		event.preventDefault()
		event.stopPropagation()
		fireAndLog(back(), SHOW_ROWS)
	}
}

watch(() => props.sending, (sending) => {
	if (sending) {
		isChoosing.value = false
	}
})

/** The dialog's own heading, which Nextcloud renders. */
function heading(): HTMLElement | null {
	const title = lead.value?.closest('[role="dialog"]')?.querySelector<HTMLElement>('h2') ?? null
	title?.setAttribute('tabindex', '-1')
	return title
}
const isTouch = props.touch()
const focus = useFirstFocus(() => (isTouch ? heading() : props.firstFocus()))
</script>

<template>
	<ModalPanel
		class="export-dialog"
		:class="{ 'export-dialog--stage': onStage }"
		size="normal"
		:title="exportText()"
		:container="props.container"
		:locked="isChoosing"
		v-bind="focus"
		@keydown.esc="onEscape"
		@close="emit('close')">
		<p ref="leadText" class="export-dialog__lead">
			<slot name="lead" />
		</p>
		<div class="export-dialog__body">
			<div
				ref="rowArea"
				class="export-dialog__rows"
				:class="{ 'export-dialog__rows--hidden': isChoosing, 'export-dialog__rows--locked': props.sending }"
				:inert="isChoosing || props.sending || undefined">
				<slot :choose="() => (isChoosing = true)" />
			</div>
			<ExportFolderPicker
				v-if="isChoosing"
				class="export-dialog__picker"
				:exporting="props.exporting" />
		</div>
		<div class="export-dialog__summary" :aria-busy="props.busy ? 'true' : undefined">
			<slot name="summary" />
		</div>
		<template #actions>
			<NcButton
				v-if="isChoosing"
				key="back"
				class="export-dialog__back"
				variant="secondary"
				v-bind="tip(t('honeycomb', 'Back to the choices'))"
				@click="fireAndLog(back(), SHOW_ROWS)">
				{{ t('honeycomb', 'Back') }}
			</NcButton>
			<slot v-else name="leave" />
			<slot name="action" />
		</template>
	</ModalPanel>
</template>

<style scoped src="./export-dialog.css" />

<style>
/* Unscoped: NcModal teleports the panel. Over the dark stage its fields and tonal buttons are the stage's in every theme, as in Edit; over the grid they follow the theme. */
.export-dialog--stage.modal-mask {
	--color-background-darker: var(--honeycomb-stage-border);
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
