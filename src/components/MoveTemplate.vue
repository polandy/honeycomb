<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { MoveFlow } from '../move/move-flow.ts'

import { computed } from 'vue'
import MoveTemplateEditor from './MoveTemplateEditor.vue'
import { NAME_TEMPLATE_PRESETS } from '../logic/name-template/presets.ts'
import { presetLabel } from '../move/name-template-text.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const template = props.flow.template
const JOB_TOKEN = '{job}'

/** The first photo's new path, the job code's parts marked, `{job}` while it is missing (MOVE-004.25). */
const example = computed(() => {
	const first = props.flow.named.value[0]
	if (first === undefined) {
		return null
	}
	const missing = !props.flow.job.ready.value
	return {
		segments: first.path.map((segment) => ({ ...segment, text: segment.job && missing ? JOB_TOKEN : segment.text })),
		extension: `.${first.candidate.rendered[0]?.extension ?? ''}`,
	}
})
</script>

<template>
	<div class="move-template">
		<div class="move-template__chips" role="radiogroup" :aria-label="t('honeycomb', 'Name template')">
			<button
				v-for="{ preset } in NAME_TEMPLATE_PRESETS"
				:key="preset"
				type="button"
				role="radio"
				class="move-template__chip"
				:aria-checked="template.chosen.value === preset"
				@click="template.choose(preset)">
				{{ presetLabel(preset) }}
			</button>
			<button
				type="button"
				role="radio"
				class="move-template__chip"
				:aria-checked="template.chosen.value === 'custom'"
				@click="template.custom()">
				{{ t('honeycomb', 'Custom') }}
			</button>
		</div>
		<p v-if="example !== null" class="move-template__example" translate="no">
			<span
				v-for="(segment, index) in example.segments"
				:key="index"
				:class="{ 'move-template__job': segment.job, 'move-template__job--missing': segment.job && props.flow.job.missing.value }">{{ segment.text }}</span>{{ example.extension }}
		</p>
		<MoveTemplateEditor v-if="template.chosen.value === 'custom'" :flow="props.flow" />
		<label class="move-template__remember">
			<input
				type="checkbox"
				role="switch"
				:checked="template.remember.value"
				@change="template.remember.value = ($event.target as HTMLInputElement).checked">
			{{ t('honeycomb', 'Remember as my template for the next move') }}
		</label>
	</div>
</template>

<style scoped>
.move-template {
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

.move-template__example {
	margin: 0;
	display: -webkit-box;
	overflow: hidden;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	line-clamp: 2;
	overflow-wrap: anywhere;
	color: var(--color-text-maxcontrast);
	font-family: var(--font-face-monospace, monospace);
}

.move-template__job {
	color: var(--color-primary-element);
	font-weight: bold;
}

.move-template__job--missing {
	color: var(--color-text-error, var(--color-error));
}

.move-template__remember {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-height: var(--default-clickable-area);
}

@media only screen and (max-width: 520px) {
	.move-template__chips {
		flex-wrap: nowrap;
		overflow-x: auto;
	}

	.move-template__chip {
		flex: none;
		min-height: 44px;
	}
}
</style>
