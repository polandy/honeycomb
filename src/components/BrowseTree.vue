<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { LibraryTreeRow } from '../logic/library-tree.ts'

import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import AppIcon from './AppIcon.vue'
import { newText, splitText } from '../folders/folders-text.ts'
import { percent } from '../logic/folder-row.ts'
import { libraryTreeRows, pathsToOpen, treeMark } from '../logic/library-tree.ts'
import { treeMove } from '../logic/tree-keys.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	tree: readonly FolderNode[]
	/** The open folder, null when the tree does not hold the open folder set. */
	selected: string | null
	includeSubfolders: boolean
	/** The open folder set's name, shown while the tree does not hold it (BROWSE-001.16). */
	openName?: string | null
}>()

const emit = defineEmits<{
	/** Shows the folder's photos (BROWSE-001.3). */
	select: [path: string]
	'update:includeSubfolders': [on: boolean]
	hide: []
}>()

const treeEl = useTemplateRef<HTMLElement>('treeEl')
const expanded = ref<ReadonlySet<string>>(new Set())
const focusedPath = ref<string | null>(null)
const rows = computed(() => libraryTreeRows(props.tree, expanded.value))

/** The one row in the tab order: the focused one, else the selected one, else the first. */
const tabStop = computed(() => {
	const shown = (path: string | null) => rows.value.some((row) => row.path === path)
	return shown(focusedPath.value) ? focusedPath.value : shown(props.selected) ? props.selected : rows.value[0]?.path ?? null
})

// The rows open down to the selected folder (BROWSE-001).
watch(() => [props.tree, props.selected] as const, ([tree, selected]) => {
	const above = selected === null ? [] : pathsToOpen(tree, selected)
	if (above.some((path) => !expanded.value.has(path))) {
		expanded.value = new Set([...expanded.value, ...above])
	}
}, { immediate: true })

/**
 *
 */
function setOpen(path: string, open: boolean) {
	const next = new Set(expanded.value)
	if (open) {
		next.add(path)
	} else {
		next.delete(path)
	}
	expanded.value = next
}

/**
 *
 */
function choose(row: LibraryTreeRow) {
	focusedPath.value = row.path
	emit('select', row.path)
}

/** The WAI-ARIA tree keys; every key stays in the tree, so none reaches the page's key map (BROWSE-001.11). */
async function onKey(event: KeyboardEvent, row: LibraryTreeRow) {
	event.stopPropagation()
	if (event.key === 'Enter' || event.key === ' ') {
		event.preventDefault()
		choose(row)
		return
	}
	const move = treeMove(rows.value, row.path, event.key)
	if (move === null) {
		return
	}
	event.preventDefault()
	if ('expand' in move) {
		setOpen(move.expand, true)
	} else if ('collapse' in move) {
		setOpen(move.collapse, false)
	} else {
		focusedPath.value = move.focus
		await nextTick()
		treeEl.value?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus()
	}
}

const inSubtree = (row: LibraryTreeRow) => props.includeSubfolders && props.selected !== null && row.path.startsWith(`${props.selected}/`)
/**
 *
 */
function split(row: LibraryTreeRow) {
	return ([['picked', row.sums.picked], ['undecided', row.sums.undecided], ['rejected', row.sums.rejected]] as const)
		.map(([kind, count]) => ({ kind, width: `${percent(count, row.sums.photos)}%` }))
}
</script>

<template>
	<aside class="browse-tree" :aria-label="t('honeycomb', 'Folder tree')">
		<div class="browse-tree__head">
			<span class="browse-tree__title">{{ t('honeycomb', 'Library') }}</span>
			<NcButton
				class="browse-tree__hide"
				variant="tertiary"
				:ariaLabel="t('honeycomb', 'Hide folder tree')"
				v-bind="tip(t('honeycomb', 'Hide folder tree'))"
				@click="emit('hide')">
				<template #icon>
					<AppIcon name="chevronLeft" />
				</template>
			</NcButton>
		</div>
		<NcCheckboxRadioSwitch
			class="browse-tree__switch"
			type="switch"
			v-bind="blockedTip(t('honeycomb', 'Include subfolders'), props.selected === null ? t('honeycomb', 'Choose a folder first.') : null)"
			:modelValue="props.includeSubfolders"
			@update:modelValue="(on: boolean) => emit('update:includeSubfolders', on)">
			{{ t('honeycomb', 'Include subfolders') }}
		</NcCheckboxRadioSwitch>
		<p v-if="props.selected === null && props.openName != null" class="browse-tree__open">
			{{ t('honeycomb', 'Open: {name}', { name: props.openName }) }}
		</p>
		<p v-if="rows.length === 0 && props.openName == null" class="browse-tree__empty">
			{{ t('honeycomb', 'No folders here.') }}
		</p>
		<ul
			ref="treeEl"
			class="browse-tree__rows"
			role="tree"
			:aria-label="t('honeycomb', 'Folders')">
			<li
				v-for="row in rows"
				:key="row.path"
				role="treeitem"
				class="browse-tree__item"
				:class="{ 'browse-tree__item--in-subtree': inSubtree(row) }"
				:style="{ '--browse-tree-level': row.level - 1 }"
				:tabindex="row.path === tabStop ? 0 : -1"
				:aria-level="row.level"
				:aria-expanded="row.expandable ? row.open : undefined"
				:aria-selected="row.path === props.selected"
				@click="choose(row)"
				@keydown="onKey($event, row)">
				<button
					v-if="row.expandable"
					type="button"
					class="browse-tree__twisty"
					tabindex="-1"
					aria-hidden="true"
					@click.stop="setOpen(row.path, !row.open)">
					<AppIcon name="chevronRight" />
				</button>
				<span v-else class="browse-tree__twisty" aria-hidden="true" />
				<AppIcon name="folder" />
				<span class="browse-tree__name" translate="no">{{ row.name }}</span>
				<span v-if="treeMark(row.sums) === 'new'" class="browse-tree__new">{{ newText(row.sums.fresh) }}</span>
				<span
					v-else-if="treeMark(row.sums) === 'done'"
					class="browse-tree__done"
					role="img"
					:aria-label="t('honeycomb', 'All done')"><AppIcon name="check" /></span>
				<span
					v-else
					class="browse-tree__split"
					role="img"
					:aria-label="splitText(row.sums)">
					<span
						v-for="part in split(row)"
						:key="part.kind"
						:class="`folder-row__split-${part.kind}`"
						:style="{ width: part.width }" />
				</span>
				<span class="browse-tree__count">{{ formatNumber(row.sums.photos) }}</span>
			</li>
		</ul>
		<p class="browse-tree__foot">
			{{ t('honeycomb', '↑ ↓ move · → ← open/close · Enter shows the folder') }}
		</p>
	</aside>
</template>

<style scoped src="./browse-tree.css" />

<style scoped src="./folder-split.css" />
