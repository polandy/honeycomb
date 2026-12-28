<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FooterRun } from '../footer-status.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import FooterStatus from './FooterStatus.vue'
import { t } from '../../shared/l10n.ts'
import { blockedTip } from '../../shared/tooltip-flow.ts'
import { stillRunningText } from '../selection-folders-step-text.ts'
import { protectedStepText, step2LockedText, stepNames, stepsLabelText, tagButtonText, trashButtonText } from '../selection-folders-text.ts'

const props = defineProps<{
	/** The photos step 1 tags over the ticked folders. */
	tagCount: number
	/** The copies step 2 would trash. */
	trashCount: number
	/** Step 1 cannot start: a scan or a run is busy, or nothing is ticked. */
	tagDisabled: boolean
	/** Step 2 waits for step 1 over the ticked folders (SELFOLDERS-005.1). */
	trashLocked: boolean
	/** Step 2 cannot start now: a run is busy or nothing would move. */
	trashDisabled: boolean
	/** The admin protects the originals: step 2 is off (SELFOLDERS-001.7). */
	originalsProtected: boolean
	/** The step the tags are written for: 1 before, 2 once written. */
	step: 1 | 2
	/** The run going on or the last one the user started (SELFOLDERS-004.14). */
	run: FooterRun | null
	/** The line without a run. */
	resting: string
	/** The next step in one line. */
	next: string
}>()

const emit = defineEmits<{
	/** Opens the confirm of step 1. */
	tag: []
	/** Opens the confirm of step 2. */
	trash: []
}>()

/** Why step 1 cannot start now; null when it can. */
const tagBlocked = computed(() => {
	if (props.tagDisabled) {
		return stillRunningText()
	}
	return props.tagCount === 0 ? t('honeycomb', 'No photo to tag') : null
})

/** Why step 2 cannot start now; null when it can. */
const trashBlocked = computed(() => {
	if (props.trashLocked) {
		return step2LockedText()
	}
	if (props.trashDisabled) {
		return stillRunningText()
	}
	return props.trashCount === 0 ? t('honeycomb', 'No copy to move') : null
})
</script>

<template>
	<footer class="step-footer" data-step-footer>
		<ol class="step-footer__stepper" :aria-label="stepsLabelText()">
			<li
				v-for="(name, index) in stepNames()"
				:key="name"
				class="step-footer__step"
				:class="{ 'step-footer__step--current': index + 1 === props.step }"
				:aria-current="index + 1 === props.step ? 'step' : undefined">
				{{ name }}
			</li>
		</ol>
		<FooterStatus :run="props.run" :resting="props.resting" :next="props.next" />
		<div class="step-footer__buttons">
			<NcButton
				variant="primary"
				v-bind="blockedTip(tagButtonText(props.tagCount), tagBlocked)"
				data-step-tag
				@click="emit('tag')">
				{{ tagButtonText(props.tagCount) }}
			</NcButton>
			<span v-if="props.originalsProtected" class="step-footer__hint" data-step-protected>{{ protectedStepText() }}</span>
			<NcButton
				v-else
				variant="secondary"
				v-bind="blockedTip(trashButtonText(props.trashCount), trashBlocked)"
				data-step-trash
				@click="emit('trash')">
				{{ trashButtonText(props.trashCount) }}
			</NcButton>
		</div>
	</footer>
</template>

<style scoped>
.step-footer {
	position: sticky;
	bottom: 0;
	z-index: 1000;
	display: grid;
	min-width: 0;
	gap: 8px;
	margin-block-start: auto;
	padding: 8px 0;
	background: var(--color-main-background);
	border-top: 1px solid var(--color-border);
}

/* The toast would cover the end of a run and its Details here, so it sits at the top. */
:global(body:has(.step-footer) .undo-toast) {
	top: calc(70px + env(safe-area-inset-top, 0px));
	bottom: auto;
}

.step-footer__stepper {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 16px;
	margin: 0;
	padding: 0;
	list-style: none;
	color: var(--color-text-maxcontrast);
}

.step-footer__step--current {
	color: var(--color-main-text);
	text-decoration: underline;
	text-underline-offset: 4px;
}

.step-footer__buttons {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
}

.step-footer__buttons :deep(.button-vue) {
	width: 100%;
}

@media (min-width: 700px) {
	.step-footer__buttons {
		grid-template-columns: repeat(2, minmax(0, 260px));
	}
}

.step-footer__hint {
	align-self: center;
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
