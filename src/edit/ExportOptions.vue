<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, nextTick, useTemplateRef, watch } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ExportChoice from './ExportChoice.vue'
import ExportFolderRow from './ExportFolderRow.vue'
import { ENTER_KEY } from '../shared/dialog-keys.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { EXPORT_TARGET } from './export-target.ts'
import { downloadText, EXPORT_ENDING, nextcloudFolderText, qualityLabel, qualityTip, sizeLabel, sizeTip } from './export-text.ts'
import { QUALITIES } from './use-export.ts'

const props = defineProps<{
	/** The export whose choices these are. */
	exporting: ReturnType<typeof useExport>
}>()

const emit = defineEmits<{
	/** `Enter` in the name. */
	submit: []
	/** The person wants another folder. */
	chooseFolder: []
	/** `Escape` in the name, which the dialog leaves to its text fields. */
	dismiss: []
}>()

const ESCAPE_KEY = 'Escape'
const SUBMIT = 'submit'
const DISMISS = 'dismiss'
const HINT_ID = 'export-name-hint'

const { options, sizes, target, folder, nameProblem, takenNote, set, setTarget } = props.exporting
const nameField = useTemplateRef<HTMLInputElement>('nameField')
const targets = [
	{ id: EXPORT_TARGET.FOLDER, label: nextcloudFolderText(), tip: t('honeycomb', 'Save the copy in your files'), icon: 'folder' },
	{ id: EXPORT_TARGET.DOWNLOAD, label: downloadText(), tip: t('honeycomb', 'Save the copy on this device'), icon: 'download' },
] as const
const sizeChoices = computed(() => sizes.value.map(({ id }) => ({ id, label: sizeLabel(id), tip: sizeTip(id) })))
const qualities = QUALITIES.map((id) => ({ id, label: qualityLabel(id), tip: qualityTip(id) }))

// A default name that the edit's read corrects is as selected as the one before, so typing still replaces it.
watch(() => options.name, (name, before) => {
	const field = nameField.value
	if (field !== null && field.value !== name && field.selectionStart === 0 && field.selectionEnd === before.length) {
		fireAndLog(nextTick(() => field.select()), 'select the name of the copy')
	}
})

/** The keys the name has of its own; those of a composed character are the keyboard's. */
function onKeydown(event: KeyboardEvent) {
	if (event.isComposing || (event.key !== ENTER_KEY && event.key !== ESCAPE_KEY)) {
		return
	}
	event.preventDefault()
	if (event.key === ENTER_KEY) {
		emit(SUBMIT)
	} else {
		emit(DISMISS)
	}
}

defineExpose({ nameField })
</script>

<template>
	<div class="export-options">
		<ExportChoice
			class="export-options__whole"
			:label="t('honeycomb', 'Save to')"
			:choices="targets"
			:chosen="target"
			@update:chosen="setTarget" />
		<template v-if="target === EXPORT_TARGET.FOLDER">
			<span class="export-options__label">{{ t('honeycomb', 'Folder') }}</span>
			<ExportFolderRow :folder="folder" @choose="emit('chooseFolder')" />
		</template>
		<label class="export-options__label" for="export-name">{{ t('honeycomb', 'File name') }}</label>
		<span class="export-options__name">
			<input
				id="export-name"
				ref="nameField"
				class="export-options__field"
				type="text"
				autocomplete="off"
				spellcheck="false"
				:value="options.name"
				:aria-invalid="nameProblem !== null"
				:aria-describedby="HINT_ID"
				@input="set({ name: ($event.target as HTMLInputElement).value })"
				@keydown="onKeydown">
			<span class="export-options__ending" aria-hidden="true">{{ EXPORT_ENDING }}</span>
		</span>
		<p
			:id="HINT_ID"
			class="export-options__hint"
			:class="{ 'export-options__hint--problem': nameProblem !== null }"
			aria-live="polite">
			{{ nameProblem ?? takenNote }}
		</p>
		<span class="export-options__label" aria-hidden="true">{{ t('honeycomb', 'Size') }}</span>
		<ExportChoice
			class="export-options__sizes"
			:label="t('honeycomb', 'Size')"
			:choices="sizeChoices"
			:chosen="options.size"
			@update:chosen="set({ size: $event })" />
		<span class="export-options__label" aria-hidden="true">{{ t('honeycomb', 'Quality') }}</span>
		<ExportChoice
			:label="t('honeycomb', 'Quality')"
			:choices="qualities"
			:chosen="options.quality"
			@update:chosen="set({ quality: $event })" />
		<NcCheckboxRadioSwitch
			class="export-options__whole"
			:modelValue="options.removeLocation"
			v-bind="tip(t('honeycomb', 'Leave the place out of the copy'))"
			@update:modelValue="set({ removeLocation: $event === true })">
			{{ t('honeycomb', 'Remove the location from the copy') }}
		</NcCheckboxRadioSwitch>
	</div>
</template>

<style scoped>
.export-options {
	display: grid;
	align-items: center;
	grid-template-columns: calc(var(--default-grid-baseline) * 18) minmax(0, 1fr);
	gap: calc(var(--default-grid-baseline) * 3);
}

.export-options__whole {
	grid-column: 1 / -1;
}

.export-options__label {
	color: var(--color-text-maxcontrast);
}

.export-options__name {
	position: relative;
	display: flex;
}

/* Two classes outrank Nextcloud's margin and padding for inputs. */
.export-options .export-options__field {
	width: 100%;
	min-height: var(--default-clickable-area);
	margin: 0;
	padding-inline-end: calc(var(--default-grid-baseline) * 12);
}

.export-options__field::selection {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.export-options__ending {
	position: absolute;
	inset-block: 0;
	inset-inline-end: calc(var(--default-grid-baseline) * 3);
	display: flex;
	align-items: center;
	color: var(--color-text-maxcontrast);
	pointer-events: none;
}

/* Its two lines are there without a text too, so nothing below moves. */
.export-options__hint {
	display: -webkit-box;
	overflow: hidden;
	grid-column: 1 / -1;
	height: 2.8em;
	margin: calc(var(--default-grid-baseline) * -2) 0 0;
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
	line-height: 1.4;
	text-align: end;
	overflow-wrap: anywhere;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
}

.export-options__hint--problem {
	color: var(--color-error-text);
}

/* Room for every size, listed or not, so a photo that loads moves none. */
.export-options__sizes {
	grid-auto-flow: row;
	grid-template-columns: repeat(3, minmax(0, 1fr));
}
</style>
