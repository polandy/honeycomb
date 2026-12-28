<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { MoveFlow } from '../move/move-flow.ts'

import { MAX_JOB_CODE } from '../logic/job-codes.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const job = props.flow.jobCode
</script>

<template>
	<div class="move-job">
		<input
			class="move-job__field"
			:class="{ 'move-job__field--missing': job.missing.value }"
			type="text"
			:maxlength="MAX_JOB_CODE"
			autocomplete="off"
			spellcheck="false"
			:value="job.code.value"
			:aria-label="t('honeycomb', 'Job code')"
			:aria-invalid="job.missing.value"
			@blur="job.ask()"
			@input="job.type(($event.target as HTMLInputElement).value)">
		<div
			v-if="job.recent.value.length > 0"
			role="group"
			class="move-job__recent"
			:aria-label="t('honeycomb', 'Recent job codes')">
			<button
				v-for="code in job.recent.value"
				:key="code"
				type="button"
				class="move-job__chip"
				:aria-pressed="job.code.value === code"
				translate="no"
				v-bind="tip(code)"
				@click="job.type(code)">
				{{ code }}
			</button>
		</div>
		<p v-if="job.missing.value" class="move-job__error" role="alert">
			{{ t('honeycomb', 'Enter a job code') }}
		</p>
		<p v-else-if="job.ready.value && job.needed.value" class="move-job__hint">
			{{ t('honeycomb', 'In the names as {code}', { code: job.sanitised.value }, undefined, PLAIN_TEXT) }}
		</p>
		<template v-else-if="job.ready.value">
			<p class="move-job__hint">
				{{ t('honeycomb', 'The job code is not part of the names.') }}
			</p>
			<button
				v-if="props.flow.template.template.value !== null"
				type="button"
				class="move-job__add"
				v-bind="tip(t('honeycomb', 'Add {job} to the name', { job: '{job}' }, undefined, PLAIN_TEXT))"
				@click="props.flow.template.addJob()">
				{{ t('honeycomb', 'Add {job} to the name', { job: '{job}' }, undefined, PLAIN_TEXT) }}
			</button>
		</template>
	</div>
</template>

<style scoped>
.move-job {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-job__field {
	width: 100%;
	min-height: var(--default-clickable-area);
	margin: 0;
}

.move-job__field--missing {
	border-color: var(--color-error);
}

.move-job__recent {
	display: flex;
	overflow-x: auto;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-job__chip,
.move-job__add {
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(var(--default-grid-baseline) * 3);
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-pill);
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.move-job__chip[aria-pressed='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.move-job__hint,
.move-job__error {
	margin: 0;
}

.move-job__hint {
	color: var(--color-text-maxcontrast);
}

.move-job__error {
	color: var(--color-text-error, var(--color-error));
}

@media only screen and (max-width: 520px) {
	.move-job__chip {
		flex: none;
		min-height: 44px;
	}
}
</style>
