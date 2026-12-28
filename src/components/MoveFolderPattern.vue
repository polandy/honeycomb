<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderPreset } from '../logic/name-template/patterns.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { nextTick, ref } from 'vue'
import NameTemplateProblem from './NameTemplateProblem.vue'
import { TOKEN_CHIPS } from '../logic/name-template/edit.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const template = props.flow.template
const field = ref<HTMLInputElement | null>(null)
// A closed details element still lays out its content for a touch probe, so the editor exists only while open.
const advanced = ref(template.folderChosen.value === 'custom')
const FOLDER_TOKENS = TOKEN_CHIPS.filter((token) => token !== '{name}')

/** The folder preset's name. */
function labelOf(preset: FolderPreset): string {
	return {
		'year-day-job': t('honeycomb', 'Year / Day and job'),
		'year-month-job': t('honeycomb', 'Year / Month / Job'),
		job: t('honeycomb', 'Job only'),
		none: t('honeycomb', 'Directly in this folder'),
	}[preset]
}

/** Puts the token at the field's caret and keeps the caret after it (MOVE-004.26). */
async function insert(token: string) {
	const input = field.value!
	const caret = template.insertFolder(token, input.selectionStart ?? input.value.length)
	await nextTick()
	input.focus()
	input.setSelectionRange(caret, caret)
}
</script>

<template>
	<fieldset class="move-folder">
		<legend>{{ t('honeycomb', 'Subfolders') }}</legend>
		<label v-for="{ preset, example } in props.flow.folderExamples.value" :key="preset" class="move-folder__preset">
			<input
				type="radio"
				name="move-folder-preset"
				:checked="template.folderChosen.value === preset"
				v-bind="tip(labelOf(preset))"
				@change="template.chooseFolder(preset)">
			<span class="move-folder__label">{{ labelOf(preset) }}</span>
			<code class="move-folder__example" translate="no">{{ example }}</code>
		</label>
		<p v-if="template.folderChosen.value === 'custom'" class="move-folder__custom">
			{{ t('honeycomb', 'Custom pattern in use') }}
		</p>
		<details
			class="move-folder__advanced"
			:open="template.folderChosen.value === 'custom'"
			@toggle="advanced = ($event.target as HTMLDetailsElement).open">
			<summary v-bind="tip(t('honeycomb', 'Advanced: edit the folder pattern'))">
				{{ t('honeycomb', 'Advanced: edit the folder pattern') }}
			</summary>
			<template v-if="advanced">
				<input
					ref="field"
					class="move-folder__field"
					type="text"
					maxlength="255"
					spellcheck="false"
					autocapitalize="off"
					autocomplete="off"
					translate="no"
					:value="template.folder.value"
					:aria-label="t('honeycomb', 'Folder pattern')"
					:aria-invalid="template.folderProblem.value !== null"
					@input="template.typeFolder(($event.target as HTMLInputElement).value)">
				<div class="move-template__tokens" role="group" :aria-label="t('honeycomb', 'Insert a token')">
					<button
						v-for="token in FOLDER_TOKENS"
						:key="token"
						type="button"
						class="move-template__token"
						translate="no"
						v-bind="tip(token)"
						@click="insert(token)">
						{{ token }}
					</button>
				</div>
				<NameTemplateProblem
					v-if="template.folderProblem.value !== null"
					:template="template.folder.value"
					:problem="template.folderProblem.value.problem"
					:column="template.folderProblem.value.column" />
			</template>
		</details>
	</fieldset>
</template>

<style scoped>
.move-folder {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
	border: none;
}

.move-folder legend {
	margin-bottom: var(--default-grid-baseline);
	font-weight: bold;
}

.move-folder__preset {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-height: var(--default-clickable-area);
}

.move-folder__example {
	margin-inline-start: auto;
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}

.move-folder__custom {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.move-folder__advanced summary {
	min-height: var(--default-clickable-area);
	line-height: var(--default-clickable-area);
	cursor: pointer;
}

.move-folder__advanced[open] {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-folder__field {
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
	font-family: var(--font-face-monospace, monospace);
}

@media only screen and (max-width: 520px) {
	.move-folder__preset,
	.move-template__token {
		min-height: 44px;
	}
}
</style>
