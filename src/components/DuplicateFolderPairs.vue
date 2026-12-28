<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderKind, FolderPair } from '../logic/folder-pairs.ts'

import { computed, ref } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import DuplicateFolderPairsSkeleton from './DuplicateFolderPairsSkeleton.vue'
import FolderKindBadge from './FolderKindBadge.vue'
import ListFailedState from './ListFailedState.vue'
import PathText from './PathText.vue'
import { copiesText } from '../duplicates/duplicates-text.ts'
import { coverageText, kindText, moreFoldersText, PAIR_ARROW, pairDecideText, pairName, pairStateText } from '../duplicates/folder-pairs-text.ts'
import { ALL_KINDS, FOLDER_KINDS, pairTexts, visiblePairs } from '../logic/folder-pairs.ts'
import { formatFileSize, t } from '../shared/l10n.ts'
import { usePathBudget } from '../shared/path-breakpoint.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	pairs: readonly FolderPair[]
	/** Whether the first page has arrived. */
	loaded: boolean
	/** Whether the first page could not be loaded. */
	failed: boolean
	/** The library roots; the root filter is offered for more than one. */
	roots: readonly string[]
}>()

const emit = defineEmits<{
	retry: []
	open: [pair: FolderPair]
}>()

/** One choice of a select: the value the filter takes and the words the user reads. */
interface Option<T> {
	readonly value: T
	readonly label: string
}

const everyRoot: Option<string> = { value: '', label: t('honeycomb', 'All library folders') }
const everyKind: Option<FolderKind | typeof ALL_KINDS> = { value: ALL_KINDS, label: t('honeycomb', 'All kinds') }
const rootOptions = computed(() => [everyRoot, ...props.roots.map((each) => ({ value: each, label: each }))])
const kindOptions = [everyKind, ...FOLDER_KINDS.map((each) => ({ value: each, label: kindText(each) }))]
const rootChoice = ref(everyRoot)
const kindChoice = ref(everyKind)
const search = ref('')
const needsDecision = ref(false)

const shown = computed(() => visiblePairs(props.pairs, { root: rootChoice.value.value, kind: kindChoice.value.value, search: search.value, needsDecision: needsDecision.value }))
const budget = usePathBudget()
const texts = computed(() => pairTexts(shown.value, budget.value))
</script>

<template>
	<div class="folder-pairs">
		<ListFailedState
			v-if="!props.loaded && props.failed"
			data-folder-pairs-failed
			:text="t('honeycomb', 'Could not load the folder pairs.')"
			:canChooseFolder="false"
			@retry="emit('retry')" />
		<DuplicateFolderPairsSkeleton v-else-if="!props.loaded" />
		<NcEmptyContent
			v-else-if="props.pairs.length === 0"
			data-folders-empty
			:name="t('honeycomb', 'No folders share copies')"
			:description="t('honeycomb', 'Scan the library; folders that hold copies of the same photos show up here.')" />
		<template v-else>
			<div class="folder-pairs__toolbar">
				<NcSelect
					v-if="props.roots.length > 1"
					v-model="rootChoice"
					class="folder-pairs__select"
					data-folder-root
					:inputLabel="t('honeycomb', 'Library folder')"
					:options="rootOptions"
					:clearable="false"
					v-bind="tip(t('honeycomb', 'Library folder'))" />
				<NcSelect
					v-model="kindChoice"
					class="folder-pairs__select"
					data-folder-kind
					:inputLabel="t('honeycomb', 'Kind')"
					:options="kindOptions"
					:clearable="false"
					v-bind="tip(t('honeycomb', 'Kind'))" />
				<NcTextField
					v-model="search"
					class="folder-pairs__search"
					data-folder-search
					type="search"
					:label="t('honeycomb', 'Search a folder')" />
				<NcCheckboxRadioSwitch v-model="needsDecision" data-folder-needs v-bind="tip(t('honeycomb', 'Needs a decision'))">
					{{ t('honeycomb', 'Needs a decision') }}
				</NcCheckboxRadioSwitch>
			</div>
			<p class="folder-pairs__order">
				{{ t('honeycomb', 'Sorted by space to free') }}
			</p>
			<ul
				v-if="shown.length > 0"
				class="folder-pairs__list"
				data-folder-list
				:aria-label="t('honeycomb', 'Folder pairs')">
				<li v-for="pair in shown" :key="pair.id">
					<button
						type="button"
						class="folder-pair"
						:data-folder-pair="pair.id"
						:aria-label="pairName(pair)"
						v-bind="tip(pairName(pair))"
						@click="emit('open', pair)">
						<span class="folder-pair__sides">
							<span class="folder-pair__side">
								<PathText :path="pair.a.path" :shown="texts.get(pair.id)?.a" />
								<FolderKindBadge :kind="pair.a.kind" />
							</span>
							<span class="folder-pair__side">
								<span aria-hidden="true">{{ PAIR_ARROW }}</span>
								<PathText :path="pair.b.path" :shown="texts.get(pair.id)?.b" />
								<FolderKindBadge :kind="pair.b.kind" />
							</span>
						</span>
						<span class="folder-pair__nums">
							<strong>{{ copiesText(pair.copies) }}</strong>
							<span>{{ formatFileSize(pair.bytes) }}</span>
						</span>
						<span class="folder-pair__foot">
							<span>{{ coverageText(Math.max(pair.a.coverage, pair.b.coverage)) }}</span>
							<span v-if="pair.moreFolders > 0">{{ moreFoldersText(pair.moreFolders) }}</span>
							<span class="folder-pair__chip">{{ pairStateText(pair) }}</span>
							<span v-if="pair.decide > 0" class="folder-pair__chip folder-pair__chip--warn">{{ pairDecideText(pair) }}</span>
						</span>
					</button>
				</li>
			</ul>
			<p v-else class="folder-pairs__none">
				{{ t('honeycomb', 'No pair matches.') }}
			</p>
		</template>
	</div>
</template>

<style scoped>
.folder-pairs {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: 0;
}

.folder-pairs__toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.folder-pairs__select {
	min-width: 180px;
}

.folder-pairs__search {
	min-width: 0;
	flex: 1 1 180px;
}

.folder-pairs__order,
.folder-pairs__none {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.folder-pairs__list {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
	list-style: none;
}

.folder-pair {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	width: 100%;
	min-height: var(--default-clickable-area);
	padding: calc(2 * var(--default-grid-baseline)) calc(3 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	color: inherit;
	text-align: start;
	cursor: pointer;
}

.folder-pair:hover,
.folder-pair:focus-visible {
	background: var(--color-background-hover);
}

.folder-pair__sides {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	min-width: 0;
}

.folder-pair__side {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	min-width: 0;
}

.folder-pair__nums {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
}

.folder-pair__foot {
	display: flex;
	flex-wrap: wrap;
	grid-column: 1 / -1;
	gap: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}

.folder-pair__chip {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-pill);
	color: var(--color-main-text);
}

.folder-pair__chip--warn {
	border-color: var(--color-warning);
}
</style>
