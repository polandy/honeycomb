<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { FilePreset } from '../logic/name-template/patterns.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed, nextTick, ref } from 'vue'
import MoveNewNames from './MoveNewNames.vue'
import NameTemplateProblem from './NameTemplateProblem.vue'
import { TOKEN_CHIPS } from '../logic/name-template/edit.ts'
import { FILE_PRESETS } from '../logic/name-template/patterns.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
	folderSet: FolderSet
	imageUrl: ImageUrlFor
}>()

const flow = props.flow
const template = flow.template
const field = ref<HTMLInputElement | null>(null)

/** Why New names lists nothing yet, null once there is a plan. */
const waiting = computed(() => {
	if (template.template.value === null) {
		return template.fileProblem.value === null ? t('honeycomb', 'Fix the folder pattern to see the new names.') : t('honeycomb', 'Fix the file name pattern to see the new names.')
	}
	if (flow.target.value === null) {
		return t('honeycomb', 'Choose a folder to see the new names.')
	}
	if (!flow.jobCode.ready.value) {
		return t('honeycomb', 'Enter a job code to see the new names.')
	}
	return flow.plan.value === null ? t('honeycomb', 'Checking the target folder…') : null
})

/** The file preset's name. */
function labelOf(preset: FilePreset): string {
	return {
		'date-time-job-number': t('honeycomb', 'Date, time, job, number'),
		'keep-names': t('honeycomb', 'Keep names'),
		'job-sequence': t('honeycomb', 'Job and sequence'),
	}[preset]
}

/** Puts the token at the field's caret, never after `.{ext}`, and keeps the caret after it (MOVE-004.26). */
async function insert(token: string) {
	const input = field.value!
	const caret = template.insertFile(token, input.selectionStart ?? input.value.length)
	await nextTick()
	input.focus()
	input.setSelectionRange(caret, caret)
}
</script>

<template>
	<div class="move-names">
		<div class="move-template__chips" role="radiogroup" :aria-label="t('honeycomb', 'File names')">
			<button
				v-for="{ preset } in FILE_PRESETS"
				:key="preset"
				type="button"
				role="radio"
				class="move-template__chip"
				:aria-checked="template.fileChosen.value === preset"
				v-bind="tip(labelOf(preset))"
				@click="template.chooseFile(preset)">
				{{ labelOf(preset) }}
			</button>
			<button
				type="button"
				role="radio"
				class="move-template__chip"
				:aria-checked="template.fileChosen.value === 'custom'"
				v-bind="tip(t('honeycomb', 'Custom pattern'))"
				@click="template.customFile()">
				{{ t('honeycomb', 'Custom pattern') }}
			</button>
		</div>
		<div v-if="template.fileChosen.value === 'custom'" class="move-template__editor">
			<input
				ref="field"
				class="move-template__field"
				type="text"
				maxlength="255"
				spellcheck="false"
				autocapitalize="off"
				autocomplete="off"
				translate="no"
				:value="template.file.value"
				:aria-label="t('honeycomb', 'File name pattern')"
				:aria-invalid="template.fileProblem.value !== null"
				@input="template.typeFile(($event.target as HTMLInputElement).value)">
			<div class="move-template__tokens" role="group" :aria-label="t('honeycomb', 'Insert a token')">
				<button
					v-for="token in TOKEN_CHIPS"
					:key="token"
					type="button"
					class="move-template__token"
					translate="no"
					v-bind="tip(token)"
					@click="insert(token)">
					{{ token }}
				</button>
			</div>
		</div>
		<NameTemplateProblem
			v-if="template.fileProblem.value !== null"
			:template="template.file.value"
			:problem="template.fileProblem.value.problem"
			:column="template.fileProblem.value.column" />
		<p v-if="flow.target.value !== null" class="move-names__into" translate="no">
			{{ t('honeycomb', 'Into {target}', { target: flow.target.value }, undefined, PLAIN_TEXT) }}
		</p>
		<p v-if="waiting !== null" class="new-names__empty">
			{{ waiting }}
		</p>
		<MoveNewNames
			v-else
			:flow="flow"
			:target="flow.target.value!"
			:plan="flow.plan.value!"
			:folderSet="props.folderSet"
			:imageUrl="props.imageUrl" />
	</div>
</template>

<style scoped>
.move-names,
.move-template__editor {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-template__chips {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-template__chip {
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(var(--default-grid-baseline) * 3);
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-pill);
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.move-template__chip[aria-checked='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.move-template__field {
	width: 100%;
	min-height: var(--default-clickable-area);
	margin: 0;
	font-family: var(--font-face-monospace, monospace);
}

.move-template__tokens {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}

.move-template__token {
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(var(--default-grid-baseline) * 2);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	font-family: var(--font-face-monospace, monospace);
}

.move-names__into {
	margin: 0;
	font-weight: bold;
	overflow-wrap: anywhere;
}

.new-names__empty {
	color: var(--color-text-maxcontrast);
}

@media only screen and (max-width: 520px) {
	.move-template__chips {
		flex-wrap: nowrap;
		overflow-x: auto;
	}

	.move-template__chip,
	.move-template__token {
		flex: none;
		min-height: 44px;
	}
}
</style>
