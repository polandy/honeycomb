<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { coveringFolder } from '../logic/similarity-folders.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The chosen folders, in the order chosen (SERIES-004.27). */
	chosen: readonly string[]
	/** While a run goes the choice stays as it is (SERIES-004.32). */
	locked: boolean
}>()

const emit = defineEmits<{
	/** Lets go of one chosen folder. */
	remove: [path: string]
	/** Lets go of every chosen folder. */
	clear: []
}>()
</script>

<template>
	<section class="similarity-chosen" data-chosen-folders>
		<div class="similarity-chosen__head">
			<h3 class="similarity-chosen__title">
				{{ t('honeycomb', 'Chosen folders ({count})', { count: formatNumber(props.chosen.length) }) }}
			</h3>
			<NcButton
				v-if="props.chosen.length > 0 && !props.locked"
				size="small"
				variant="tertiary"
				v-bind="tip(t('honeycomb', 'Clear all'))"
				@click="emit('clear')">
				{{ t('honeycomb', 'Clear all') }}
			</NcButton>
		</div>
		<ul v-if="props.chosen.length > 0" class="similarity-chosen__chips">
			<li
				v-for="path in props.chosen"
				:key="path"
				class="similarity-chosen__chip"
				data-chosen-folder>
				<span translate="no">{{ path }}</span>
				<span v-if="coveringFolder(props.chosen, path) !== null" class="similarity-chosen__covered">
					{{ t('honeycomb', 'covered by {path}', { path: coveringFolder(props.chosen, path)! }) }}
				</span>
				<NcButton
					v-if="!props.locked"
					size="small"
					variant="tertiary-no-background"
					:aria-label="t('honeycomb', 'Remove {path}', { path })"
					v-bind="tip(t('honeycomb', 'Remove {path}', { path }))"
					@click="emit('remove', path)">
					<template #icon>
						<AppIcon name="close" />
					</template>
				</NcButton>
			</li>
		</ul>
		<p v-else class="similarity-chosen__empty">
			{{ t('honeycomb', 'Tick the folders to compare in the tree.') }}
		</p>
	</section>
</template>

<style scoped>
.similarity-chosen {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	padding: calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.similarity-chosen__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.similarity-chosen__title {
	margin: 0;
	font-size: 1em;
}

.similarity-chosen__chips {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
	list-style: none;
}

.similarity-chosen__chip {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	padding-inline-start: calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
	min-height: var(--default-clickable-area);
}

.similarity-chosen__covered,
.similarity-chosen__empty {
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
