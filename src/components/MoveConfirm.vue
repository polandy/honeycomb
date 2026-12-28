<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { MoveFlow } from '../move/move-flow.ts'

import { computed } from 'vue'
import { confirmNote, conflictsText, photosAndFilesText } from '../move/move-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
}>()

const flow = props.flow
const sent = computed(() => (flow.plan.value ?? []).filter((picture) => picture.sent))
const firstPath = computed(() => sent.value[0]?.files[0]?.path ?? null)
const replacing = computed(() => sent.value.some((picture) => picture.files.some((file) => file.replace !== null)))
/** How many conflicted pictures get each choice. */
const conflicts = computed(() => {
	const conflicted = (flow.plan.value ?? []).filter((picture) => picture.inConflict)
	const replace = conflicted.filter((picture) => picture.files.some((file) => file.replace !== null)).length
	const skip = conflicted.filter((picture) => !picture.sent).length
	return { total: conflicted.length, text: conflictsText(conflicted.length - replace - skip, skip, replace) }
})
const leaving = computed(() => flow.leaving.value.size)
</script>

<template>
	<div class="move-confirm">
		<dl class="move-confirm__rows">
			<div class="move-confirm__row">
				<dt>{{ t('honeycomb', 'Into') }}</dt>
				<dd>
					<span translate="no">{{ flow.target.value }}</span>
					<button
						type="button"
						class="move-confirm__change"
						v-bind="tip(t('honeycomb', 'Change'))"
						@click="flow.go(1)">
						{{ t('honeycomb', 'Change') }}
					</button>
				</dd>
			</div>
			<div v-if="firstPath !== null" class="move-confirm__row">
				<dt>{{ t('honeycomb', 'First file') }}</dt>
				<dd>
					<code translate="no">{{ firstPath }}</code>
					<button
						type="button"
						class="move-confirm__change"
						v-bind="tip(t('honeycomb', 'Change'))"
						@click="flow.go(2)">
						{{ t('honeycomb', 'Change') }}
					</button>
				</dd>
			</div>
			<div class="move-confirm__row">
				<dt>{{ t('honeycomb', 'Moving') }}</dt>
				<dd>
					<span>{{ photosAndFilesText(sent.length, flow.counts.value.files) }}</span>
				</dd>
			</div>
			<div v-if="conflicts.total > 0" class="move-confirm__row">
				<dt>{{ t('honeycomb', 'Conflicts') }}</dt>
				<dd>
					<span>{{ conflicts.text }}</span>
					<button
						type="button"
						class="move-confirm__change"
						v-bind="tip(t('honeycomb', 'Review'))"
						@click="flow.showFiltered('conflicts')">
						{{ t('honeycomb', 'Review') }}
					</button>
				</dd>
			</div>
			<div v-if="leaving > 0" class="move-confirm__row move-confirm__row--leaving">
				<dt>{{ t('honeycomb', 'Not moved') }}</dt>
				<dd>
					<span>{{ n('honeycomb', '{count} photo', '{count} photos', leaving, { count: formatNumber(leaving) }, PLAIN_TEXT) }}</span>
					<button
						type="button"
						class="move-confirm__change"
						v-bind="tip(t('honeycomb', 'Show'))"
						@click="flow.showFiltered('not-moved')">
						{{ t('honeycomb', 'Show') }}
					</button>
				</dd>
			</div>
		</dl>
		<p class="move-confirm__note">
			{{ confirmNote(replacing) }}
		</p>
		<label class="move-confirm__remember">
			<input v-model="flow.template.remember.value" type="checkbox" v-bind="tip(t('honeycomb', 'Remember these patterns for the next move'))">
			{{ t('honeycomb', 'Remember these patterns for the next move') }}
		</label>
	</div>
</template>

<style scoped>
.move-confirm {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 3);
}

.move-confirm__rows {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0;
}

.move-confirm__row {
	display: grid;
	grid-template-columns: 7em 1fr;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
}

.move-confirm__row dt {
	color: var(--color-text-maxcontrast);
}

.move-confirm__row dd {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0;
	overflow-wrap: anywhere;
}

.move-confirm__row--leaving dd span {
	color: var(--color-error-text);
}

.move-confirm__change {
	min-height: var(--default-clickable-area);
	margin: 0;
}

.move-confirm__note {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.move-confirm__remember {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-height: var(--default-clickable-area);
}

@media only screen and (max-width: 520px) {
	.move-confirm__change,
	.move-confirm__remember {
		min-height: 44px;
	}
}
</style>
