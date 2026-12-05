<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { MoveFlow } from '../move/move-flow.ts'

import { computed, nextTick, ref } from 'vue'
import NameTemplateProblem from './NameTemplateProblem.vue'
import { TOKEN_CHIPS } from '../logic/name-template/edit.ts'
import { renderedPath } from '../logic/name-template/render.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const template = props.flow.template
const PREVIEWED = 3
const field = ref<HTMLInputElement | null>(null)
const preview = computed(() => props.flow.named.value.slice(0, PREVIEWED).map(({ picture, candidate }) => ({
	key: `${picture.folder}/${picture.baseName}`,
	name: picture.baseName,
	paths: candidate.rendered.map((file) => renderedPath(file, null)),
})))

/** Puts the token at the field's caret, never after `.{ext}`, and keeps the caret after it (MOVE-004.26). */
async function insert(token: string) {
	const input = field.value!
	const caret = template.insert(token, input.selectionStart ?? input.value.length)
	await nextTick()
	input.focus()
	input.setSelectionRange(caret, caret)
}
</script>

<template>
	<div class="move-template__editor">
		<input
			ref="field"
			class="move-template__field"
			type="text"
			maxlength="255"
			spellcheck="false"
			autocapitalize="off"
			autocomplete="off"
			translate="no"
			:value="template.text.value"
			:aria-label="t('honeycomb', 'Custom name template')"
			:aria-invalid="template.problem.value !== null"
			@input="template.type(($event.target as HTMLInputElement).value)">
		<div class="move-template__tokens" role="group" :aria-label="t('honeycomb', 'Insert a token')">
			<button
				v-for="token in TOKEN_CHIPS"
				:key="token"
				type="button"
				class="move-template__token"
				translate="no"
				@click="insert(token)">
				{{ token }}
			</button>
		</div>
		<NameTemplateProblem
			v-if="template.problem.value !== null"
			:template="template.text.value"
			:problem="template.problem.value.problem"
			:column="template.problem.value.column" />
		<ul v-else class="move-template__preview" :aria-label="t('honeycomb', 'Preview with the first photos')">
			<li v-for="row in preview" :key="row.key">
				<span class="move-template__old" translate="no">{{ row.name }}</span>
				<code v-for="path in row.paths" :key="path" translate="no">{{ path }}</code>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.move-template__editor {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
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

.move-template__preview {
	margin: 0;
	padding: 0;
	list-style: none;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
}

.move-template__preview li {
	display: flex;
	flex-direction: column;
	padding: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	border-block-end: 1px solid var(--color-border);
	overflow-wrap: anywhere;
}

.move-template__preview li:last-child {
	border-block-end: 0;
}

.move-template__old {
	color: var(--color-text-maxcontrast);
}
</style>
