<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LandingState } from '../logic/move-landing.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed } from 'vue'
import { photosAndFilesText } from '../move/move-text.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const JOB_TOKEN = '{job}'
const job = props.flow.jobCode
/** The first photo's new name, `{job}` standing in while the job code is missing. */
const name = computed(() => props.flow.firstName.value.map((segment) => ({ ...segment, text: segment.job && !job.ready.value ? JOB_TOKEN : segment.text })))
const photos = computed(() => props.flow.named.value.length - props.flow.leaving.value.size)

/** The tag after a folder of the breadcrumb. */
function tagOf(state: Exclude<LandingState, null>): string {
	return { chosen: t('honeycomb', 'chosen'), exists: t('honeycomb', 'exists'), new: t('honeycomb', 'new') }[state]
}
</script>

<template>
	<div class="move-landing" role="group" :aria-label="t('honeycomb', 'The photos will land in')">
		<span
			v-for="(segment, index) in props.flow.landing.value"
			:key="index"
			class="move-landing__segment"
			:class="segment.state === null ? null : `move-landing__segment--${segment.state}`">
			<span class="move-landing__name" translate="no">{{ segment.name }}</span>
			<span v-if="segment.state !== null" class="move-landing__tag">{{ tagOf(segment.state) }}</span>
		</span>
		<code v-if="name.length > 0" class="move-landing__file" translate="no"><span
			v-for="(segment, index) in name"
			:key="index"
			:class="{ 'move-landing__job': segment.job, 'move-landing__job--missing': segment.job && job.missing.value }">{{ segment.text }}</span>.{{ props.flow.firstExtension.value }}</code>
		<span v-if="props.flow.plan.value !== null" class="move-landing__count">{{ photosAndFilesText(photos, props.flow.counts.value.files) }}</span>
	</div>
</template>

<style scoped>
.move-landing {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline);
	padding: calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-element, var(--border-radius-large));
	background: var(--color-background-dark);
	overflow-wrap: anywhere;
}

.move-landing__segment::after {
	content: '/';
	color: var(--color-text-maxcontrast);
}

.move-landing__segment {
	display: inline-flex;
	align-items: baseline;
	gap: var(--default-grid-baseline);
}

.move-landing__tag {
	padding: 0 var(--default-grid-baseline);
	border-radius: var(--border-radius-pill);
	background: var(--color-main-background);
	color: var(--color-text-maxcontrast);
	font-size: 0.8em;
}

.move-landing__segment--new .move-landing__tag {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}

.move-landing__file {
	font-family: var(--font-face-monospace, monospace);
}

.move-landing__job {
	color: var(--color-primary-element);
	font-weight: bold;
}

.move-landing__job--missing {
	color: var(--color-text-error, var(--color-error));
}

.move-landing__count {
	margin-inline-start: auto;
	color: var(--color-text-maxcontrast);
}
</style>
