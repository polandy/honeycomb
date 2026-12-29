<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichCopyFlow } from '../immich/immich-copy-flow.ts'
import type { PlannedCopy } from '../logic/immich-copy-plan.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { copyRowText } from '../immich/immich-copy-text.ts'
import { formatFileSize, n, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: ImmichCopyFlow
}>()

const flow = props.flow
/** Takes a photo copied before in; its button goes, so the focus moves to the row. */
function copyAgain(event: Event, key: string) {
	(event.currentTarget as HTMLElement).closest('li')?.focus() // cast: a click's current target is its button
	flow.copyAgain(key)
}

/** The shown rows grouped by target subfolder, in the order the folders first appear. */
const groups = computed(() => {
	const byFolder = new Map<string, PlannedCopy[]>()
	for (const row of flow.shown.value) {
		byFolder.set(row.folder, [...(byFolder.get(row.folder) ?? []), row])
	}
	return [...byFolder]
})
const VIEWS = computed(() => [
	{ id: 'all' as const, label: t('honeycomb', 'All {count}', { count: flow.plan.value.length }) },
	{ id: 'conflicts' as const, label: t('honeycomb', 'Conflicts {count}', { count: flow.counts.value.conflicts }) },
	{ id: 'skipped' as const, label: t('honeycomb', 'Not copied {count}', { count: flow.counts.value.notCopied }) },
])
/** The extensions a row writes: its members' and the sidecar's. */
const files = (row: PlannedCopy) => [...row.extensions, ...(row.sidecar === null ? [] : [row.sidecar])].join(', ')
</script>

<template>
	<div class="immich-copy-names">
		<p v-if="!flow.writable.value" class="immich-copy-names__refused" role="alert">
			{{ t('honeycomb', 'No permission to create files in {folder}. Go back and choose another folder.', { folder: flow.target.value }) }}
		</p>
		<div class="immich-copy-names__views" role="group" :aria-label="t('honeycomb', 'Show')">
			<button
				v-for="view in VIEWS"
				:key="view.id"
				type="button"
				:aria-pressed="flow.view.value === view.id"
				v-bind="tip(view.label)"
				@click="flow.view.value = view.id">
				{{ view.label }}
			</button>
		</div>
		<section v-for="[folder, rows] in groups" :key="folder" class="immich-copy-names__group">
			<h4><code>{{ flow.target.value }}/{{ folder }}/</code> {{ n('honeycomb', '{count} photo', '{count} photos', rows.length, { count: rows.length }) }}</h4>
			<ul>
				<li
					v-for="row in rows"
					:key="row.source.key"
					class="immich-copy-names__row"
					tabindex="-1"
					:class="{ 'immich-copy-names__row--skip': !row.copies }"
					:data-state="row.state">
					<span class="immich-copy-names__old">{{ row.source.names.join(' + ') }}</span>
					<code class="immich-copy-names__new">{{ row.shownName }}.{{ row.extensions[0] }}</code>
					<span class="immich-copy-names__files">{{ row.copies ? `${files(row)} · ${formatFileSize(row.source.bytes)}` : t('honeycomb', 'Not copied') }}</span>
					<span class="immich-copy-names__state">{{ copyRowText(row.state) }}</span>
					<div v-if="row.before !== null" class="immich-copy-names__before">
						<span>{{ t('honeycomb', 'At') }} <code>/{{ row.before }}</code></span>
						<NcButton v-bind="tip(t('honeycomb', 'Copy again'))" @click="copyAgain($event, row.source.key)">
							{{ t('honeycomb', 'Copy again') }}
						</NcButton>
					</div>
					<div
						v-if="row.state === 'conflict' || row.state === 'skipped'"
						class="immich-copy-names__choice"
						role="radiogroup"
						:aria-label="t('honeycomb', 'Conflict of {name}', { name: row.source.names[0] ?? '' })">
						<span>{{ t('honeycomb', 'Never replaced:') }}</span>
						<button
							type="button"
							role="radio"
							:aria-checked="flow.choiceOf(row.source.key) === 'suffix'"
							v-bind="tip(t('honeycomb', 'Add suffix'))"
							@click="flow.choose(row.source.key, 'suffix')">
							{{ t('honeycomb', 'Add suffix') }}
						</button>
						<button
							type="button"
							role="radio"
							:aria-checked="flow.choiceOf(row.source.key) === 'skip'"
							v-bind="tip(t('honeycomb', 'Skip'))"
							@click="flow.choose(row.source.key, 'skip')">
							{{ t('honeycomb', 'Skip') }}
						</button>
					</div>
				</li>
			</ul>
		</section>
	</div>
</template>

<style scoped>
.immich-copy-names__views,
.immich-copy-names__choice {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
	align-items: center;
}

.immich-copy-names__views [aria-pressed='true'],
.immich-copy-names__choice [aria-checked='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

.immich-copy-names__group h4 {
	margin: calc(var(--default-grid-baseline) * 3) 0 var(--default-grid-baseline);
	overflow-wrap: anywhere;
}

.immich-copy-names__group ul {
	margin: 0;
	padding: 0;
	list-style: none;
}

.immich-copy-names__row {
	display: grid;
	grid-template-columns: 1fr auto;
	gap: 2px calc(var(--default-grid-baseline) * 2);
	padding: var(--default-grid-baseline) 0;
	border-bottom: 1px solid var(--color-border);
}

.immich-copy-names__row--skip > :not(.immich-copy-names__choice, .immich-copy-names__before) {
	opacity: 0.7;
}

.immich-copy-names__old,
.immich-copy-names__files {
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}

.immich-copy-names__new {
	overflow-wrap: anywhere;
}

.immich-copy-names__choice,
.immich-copy-names__before {
	grid-column: 1 / -1;
}

.immich-copy-names__before {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	align-items: center;
	overflow-wrap: anywhere;
}

.immich-copy-names__refused {
	color: var(--color-text-error, var(--color-error));
}
</style>
