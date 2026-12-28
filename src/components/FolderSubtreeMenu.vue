<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderMenuEntry } from '../folders/folder-menu-entry.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import FolderMenuItem from './FolderMenuItem.vue'
import { deleteFolderText } from '../folders/folder-delete-text.ts'
import { deleteEntry } from '../folders/folder-delete.ts'
import { filesAppHref } from '../folders/folder-menu-entry.ts'
import { menuGroupTexts, nothingToReopenText } from '../folders/folders-text.ts'
import { batchMarks, scopeSums, subtreeState } from '../logic/folder-hierarchy.ts'
import { t } from '../shared/l10n.ts'

/** The ⋯ menu of a row with subfolders, in the groups of FOLDERS-007.12 (FOLDERS-008.13, DELETE-007). */
const props = withDefaults(defineProps<{
	node: FolderNode
	label: string
	includeSubfolders: boolean
	roots?: readonly string[]
	originalsProtected?: boolean
	/** The entry a module adds under *Organise*, null for none (SELFOLDERS-001.13). */
	organise?: FolderMenuEntry | null
}>(), { roots: () => [], originalsProtected: false, organise: null })

const emit = defineEmits<{
	cull: []
	markAllDone: []
	reopenAll: []
	/** Move the whole folder to the trash bin after a confirm (DELETE-007). */
	deleteFolder: []
	close: []
}>()

const groups = menuGroupTexts()
const cullable = computed(() => subtreeState(scopeSums(props.node, props.includeSubfolders)) === 'open')
const reopenable = computed(() => batchMarks(props.node).reopen.length > 0)
/** The folder in the Files app. */
const filesHref = computed(() => filesAppHref(props.node.path))
const deleting = computed(() => deleteEntry({ path: props.node.path, permissions: props.node.row?.permissions ?? null }, props.roots, props.originalsProtected))
</script>

<template>
	<ConfirmDialog
		:title="props.label"
		:confirmLabel="t('honeycomb', 'Cull')"
		:confirmBlocked="cullable ? null : t('honeycomb', 'No open folder with photos')"
		cancel
		@confirm="emit('cull')"
		@cancel="emit('close')">
		<div class="folder-menu folder-subtree-menu">
			<div role="group" class="folder-menu__group" :aria-label="groups.cull">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.cull }}
				</p>
				<FolderMenuItem :label="t('honeycomb', 'Mark all done')" icon="check" @select="emit('markAllDone')" />
				<FolderMenuItem
					:label="t('honeycomb', 'Reopen all')"
					icon="undo"
					:disabledReason="reopenable ? null : nothingToReopenText()"
					@select="emit('reopenAll')" />
			</div>
			<div role="group" class="folder-menu__group" :aria-label="groups.look">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.look }}
				</p>
				<FolderMenuItem :label="t('honeycomb', 'Open in Files')" icon="open" :href="filesHref" />
			</div>
			<div
				v-if="props.organise !== null"
				role="group"
				class="folder-menu__group"
				:aria-label="groups.organise">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.organise }}
				</p>
				<FolderMenuItem
					:label="props.organise.label"
					icon="folders"
					:badge="props.organise.badge"
					:pending="props.organise.pending === true"
					:disabledReason="props.organise.disabledReason"
					@select="emit('close'); props.organise.run()" />
			</div>
			<template v-if="deleting.state !== 'hidden'">
				<hr role="separator" class="folder-menu__separator">
				<FolderMenuItem
					:label="deleteFolderText()"
					icon="trash"
					danger
					:disabledReason="deleting.state === 'disabled' ? deleting.reason : null"
					@select="emit('deleteFolder')" />
			</template>
		</div>
	</ConfirmDialog>
</template>

<style scoped src="./folder-menu.css" />
