<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PairRuleApi } from '../duplicates/pair-rule-run.ts'
import type { FolderPair, PairSide } from '../logic/folder-pairs.ts'

import { computed, onMounted } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { PREVIEW_FAILED, SAVE_FAILED, usePairRule } from '../duplicates/pair-rule-run.ts'
import { checkCauseText, decideCauseText, incompleteCountsText, keepText, mergeTotalsText, previewFiguresText } from '../duplicates/pair-rule-text.ts'
import { suggestedSide } from '../logic/pair-rule.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The pair whose rule is chosen; its `keep` is the stored rule. */
	pair: FolderPair
	api: PairRuleApi
}>()

const emit = defineEmits<{
	/** A rule was stored: the keepers and the pair's state changed. */
	ruleStored: []
}>()

const rule = usePairRule(props.api, () => props.pair, () => emit('ruleStored'))
const suggested = computed(() => suggestedSide(props.pair))
const choices = computed(() => [
	{ side: 'a' as const, label: keepText(props.pair.a.path) },
	{ side: 'b' as const, label: keepText(props.pair.b.path) },
	{ side: null, label: t('honeycomb', 'Decide per group') },
])
/** One radio group per pair, so two open pairs never share it. */
const groupName = computed(() => `pair-rule-${props.pair.id}`)

const DECIDE = 'decide'
/** The checked radio; v-model sets every radio again on each render, so a failed save shows the stored rule. */
const model = computed<PairSide | typeof DECIDE>({
	get: () => rule.picked.value ?? DECIDE,
	set: (value) => fireAndLog(rule.pick(value === DECIDE ? null : value), SAVE_FAILED),
})

onMounted(() => fireAndLog(rule.loadPreview(), PREVIEW_FAILED))
</script>

<template>
	<fieldset class="pair-rule" data-pair-rule>
		<legend class="pair-rule__legend">
			{{ t('honeycomb', 'Rule for this pair') }}
		</legend>
		<label v-for="choice in choices" :key="choice.side ?? 'decide'" class="pair-rule__choice">
			<input
				v-model="model"
				type="radio"
				:name="groupName"
				:value="choice.side ?? DECIDE"
				v-bind="tip(choice.label)">
			{{ choice.label }}
			<span v-if="choice.side !== null && choice.side === suggested" class="pair-rule__suggested">{{ t('honeycomb', 'Suggested') }}</span>
		</label>
		<p
			v-if="rule.saveFailed.value"
			class="pair-rule__failed"
			role="alert"
			data-pair-rule-failed>
			{{ t('honeycomb', 'Could not save the rule. Try again.') }}
		</p>
		<div class="pair-rule__preview" aria-live="polite" data-pair-rule-preview>
			<template v-if="rule.stored.value === null">
				{{ t('honeycomb', 'Pick a rule to see what it would do. Nothing changes until you review.') }}
			</template>
			<template v-else-if="rule.previewFailed.value">
				<span>{{ t('honeycomb', 'Could not load the preview.') }}</span>
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Try again'))" @click="fireAndLog(rule.loadPreview(), PREVIEW_FAILED)">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
			</template>
			<template v-else-if="rule.preview.value !== null">
				<p class="pair-rule__figures">
					{{ previewFiguresText(rule.preview.value) }}
				</p>
				<p v-if="rule.preview.value.decide > 0" class="pair-rule__note">
					{{ decideCauseText() }}
				</p>
				<p v-if="rule.preview.value.check > 0" class="pair-rule__note">
					{{ checkCauseText() }}
				</p>
				<p class="pair-rule__note">
					{{ mergeTotalsText(rule.preview.value.merge) }}
				</p>
				<p v-if="rule.preview.value.follow > 0" class="pair-rule__note" data-pair-rule-incomplete>
					{{ incompleteCountsText() }}
				</p>
			</template>
		</div>
	</fieldset>
</template>

<style scoped>
.pair-rule {
	display: flex;
	flex-direction: column;
	margin: 0;
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	min-width: 0;
}

.pair-rule__legend {
	padding: 0 var(--default-grid-baseline);
	font-weight: bold;
}

.pair-rule__choice {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
	overflow-wrap: anywhere;
	cursor: pointer;
}

.pair-rule__suggested {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
	font-size: 0.85em;
}

.pair-rule__failed {
	color: var(--color-error-text);
}

.pair-rule__preview {
	margin-top: var(--default-grid-baseline);
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	border-radius: var(--border-radius-large);
	background: var(--color-background-dark);
}

.pair-rule__figures {
	font-weight: bold;
}

.pair-rule__note {
	color: var(--color-text-maxcontrast);
}
</style>
