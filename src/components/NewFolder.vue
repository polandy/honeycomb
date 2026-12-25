<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { createFolder as apiCreateFolder, FolderCreateError } from '../api/index.ts'
import { folderNameProblem } from '../logic/folder-name.ts'
import { folderName } from '../logic/move-targets.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The folder the new one goes into; the empty path is the root. */
	parent: string
	create?: (parent: string, name: string) => Promise<{ name: string, path: string }>
}>(), {
	create: apiCreateFolder,
})

const emit = defineEmits<{
	created: [folder: { parent: string, path: string }]
}>()

const open = ref(false)
const name = ref('')
const refused = ref<string | null>(null)
const busy = ref(false)
const input = ref<HTMLInputElement | null>(null)

const NAME_PROBLEMS = {
	empty: () => t('honeycomb', 'Enter a name for the folder.'),
	invalid: () => t('honeycomb', 'This name is not allowed: no / \\ : * ? " < > |, and no dot or space at its start or space at its end.', undefined, undefined, PLAIN_TEXT),
}
const REFUSALS = {
	exists: () => t('honeycomb', 'A folder with this name already exists here.'),
	gone: () => t('honeycomb', 'The folder is gone. Close this list and open it again.'),
	'not-writable': () => t('honeycomb', 'You may not create folders here.'),
	invalid: NAME_PROBLEMS.invalid,
}

const where = computed(() => (props.parent === ''
	? t('honeycomb', 'New folder in the root')
	: t('honeycomb', 'New folder in {folder}', { folder: folderName(props.parent) }, undefined, PLAIN_TEXT)))
const problem = computed(() => {
	const found = folderNameProblem(name.value)
	return refused.value ?? (found === null ? null : NAME_PROBLEMS[found]())
})

/** Opens the name field, empty. */
async function show() {
	name.value = ''
	refused.value = null
	open.value = true
	await nextTick()
	input.value?.focus()
}

/** Closes the name field without creating. */
function cancel() {
	open.value = false
}

/** Creates the folder; a refusal keeps the field open with its message. */
async function submit() {
	if (busy.value || folderNameProblem(name.value) !== null) {
		return
	}
	busy.value = true
	try {
		const created = await props.create(props.parent, name.value)
		open.value = false
		emit('created', { parent: props.parent, path: created.path })
	} catch (error) {
		refused.value = error instanceof FolderCreateError ? REFUSALS[error.reason]() : t('honeycomb', 'Could not create the folder.')
		if (!(error instanceof FolderCreateError)) {
			logger.error('Could not create the folder', { error })
		}
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<div class="new-folder">
		<button
			v-if="!open"
			type="button"
			class="new-folder__open"
			v-bind="tip(t('honeycomb', 'New folder'))"
			@click="fireAndLog(show(), 'Could not open the name field')">
			{{ t('honeycomb', 'New folder') }}
		</button>
		<div
			v-else
			class="new-folder__form"
			role="group"
			:aria-label="where">
			<label class="new-folder__label">
				{{ where }}
				<input
					ref="input"
					v-model="name"
					class="new-folder__field"
					type="text"
					autocomplete="off"
					spellcheck="false"
					:aria-invalid="problem !== null"
					@input="refused = null"
					@keydown.enter.prevent="fireAndLog(submit(), 'Could not create the folder')"
					@keydown.esc.stop.prevent="cancel">
			</label>
			<div class="new-folder__buttons">
				<button
					type="button"
					class="new-folder__create"
					v-bind="blockedTip(t('honeycomb', 'Create'), problem ?? (busy ? t('honeycomb', 'Still running') : null))"
					@click="fireAndLog(submit(), 'Could not create the folder')">
					{{ t('honeycomb', 'Create') }}
				</button>
				<button
					type="button"
					class="new-folder__cancel"
					v-bind="tip(t('honeycomb', 'Cancel'))"
					@click="cancel">
					{{ t('honeycomb', 'Cancel') }}
				</button>
			</div>
			<p v-if="problem !== null" class="new-folder__error" role="alert">
				{{ problem }}
			</p>
		</div>
	</div>
</template>

<style scoped src="./new-folder.css" />
