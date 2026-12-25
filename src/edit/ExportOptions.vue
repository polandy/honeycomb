<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useExport } from './use-export.ts'

import { computed, nextTick, useTemplateRef, watch } from 'vue'
import ExportChoice from './ExportChoice.vue'
import ExportFolderRow from './ExportFolderRow.vue'
import ExportLook from './ExportLook.vue'
import { ENTER_KEY } from '../shared/dialog-keys.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { EXPORT_TARGET } from './export-target.ts'
import { downloadText, EXPORT_ENDING, nextcloudFolderText } from './export-text.ts'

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
const sizeIds = computed(() => sizes.value.map(({ id }) => id))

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
		<ExportLook :options="options" :sizes="sizeIds" @change="set" />
	</div>
</template>

<style scoped src="./export-options.css" />
