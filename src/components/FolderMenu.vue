<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderMenuEntry } from '../folders/folder-menu-entry.ts'
import type { FolderRow } from '../logic/folder-row.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import FolderMenuItem from './FolderMenuItem.vue'
import { deleteFolderText } from '../folders/folder-delete-text.ts'
import { deleteEntry } from '../folders/folder-delete.ts'
import { filesAppHref } from '../folders/folder-menu-entry.ts'
import { menuGroupTexts, readOnlyFolderText } from '../folders/folders-text.ts'
import { folderName, isRateable } from '../logic/folder-row.ts'
import { canDeleteRejects } from '../logic/library-rejects.ts'
import { formatNumber, t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	row: FolderRow
	/** The library roots, whose folders keep no *Delete folder…* (DELETE-007.1). */
	roots?: readonly string[]
	/** Whether an admin protects the originals, which hides *Move folder…* and the deletes (MOVE-004.31, DELETE-007.1). */
	originalsProtected?: boolean
	/** The entry a module adds under *Organise*, null for none (SELFOLDERS-001.13). */
	organise?: FolderMenuEntry | null
}>(), { roots: () => [], originalsProtected: false, organise: null })

const emit = defineEmits<{
	/** Cull the folder, with its subfolders or without. */
	cull: [subfolders: boolean]
	/** Mark the open folder done, or reopen the done one, without a dialog (FOLDERS-008.2, .4). */
	markDone: []
	reopen: []
	/** Open the folder's grid with the move dialog on every picture (MOVE-005.12). */
	moveFolder: []
	/** Show the folder in the Browse view (FOLDERS-007.32). */
	browse: []
	/** Delete the folder's rejected photos (DELETE-005.2). */
	deleteRejects: []
	/** Move the whole folder to the trash bin after a confirm (DELETE-007). */
	deleteFolder: []
	close: []
}>()

const name = computed(() => folderName(props.row))
const readOnly = computed(() => !isRateable(props.row))
const readOnlyReason = computed(() => (readOnly.value ? readOnlyFolderText() : null))
const groups = menuGroupTexts()
/** The folder in the Files app. */
const filesHref = computed(() => filesAppHref(props.row.path))
const rejects = computed(() => canDeleteRejects(props.row) && !props.originalsProtected)
const deleting = computed(() => deleteEntry(props.row, props.roots, props.originalsProtected))
const organising = computed(() => !props.originalsProtected || props.organise !== null)
</script>

<template>
	<ConfirmDialog
		:title="name"
		:confirmLabel="t('honeycomb', 'Cull')"
		:confirmBlocked="readOnlyReason"
		cancel
		@confirm="emit('cull', false)"
		@cancel="emit('close')">
		<div class="folder-menu">
			<div role="group" class="folder-menu__group" :aria-label="groups.cull">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.cull }}
				</p>
				<FolderMenuItem
					:label="t('honeycomb', 'Cull with subfolders')"
					icon="subfolders"
					:disabledReason="readOnlyReason"
					@select="emit('cull', true)" />
				<FolderMenuItem
					v-if="!readOnly"
					:label="props.row.done === null ? t('honeycomb', 'Mark done') : t('honeycomb', 'Reopen')"
					:icon="props.row.done === null ? 'check' : 'undo'"
					@select="props.row.done === null ? emit('markDone') : emit('reopen')" />
			</div>
			<div role="group" class="folder-menu__group" :aria-label="groups.look">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.look }}
				</p>
				<FolderMenuItem
					class="folder-menu__browse"
					:label="t('honeycomb', 'Browse')"
					icon="browse"
					@select="emit('browse')" />
				<FolderMenuItem :label="t('honeycomb', 'Open in Files')" icon="open" :href="filesHref" />
			</div>
			<div
				v-if="organising"
				role="group"
				class="folder-menu__group"
				:aria-label="groups.organise">
				<p class="folder-menu__heading" aria-hidden="true">
					{{ groups.organise }}
				</p>
				<FolderMenuItem
					v-if="!props.originalsProtected"
					:label="t('honeycomb', 'Move folder…')"
					icon="folder"
					:disabledReason="readOnlyReason"
					@select="emit('moveFolder')" />
				<FolderMenuItem
					v-if="props.organise !== null"
					:label="props.organise.label"
					icon="folders"
					:badge="props.organise.badge"
					:pending="props.organise.pending === true"
					:disabledReason="props.organise.disabledReason"
					@select="emit('close'); props.organise.run()" />
			</div>
			<template v-if="rejects || deleting.state !== 'hidden'">
				<hr role="separator" class="folder-menu__separator">
				<FolderMenuItem
					v-if="rejects"
					:label="t('honeycomb', 'Delete {count} rejected…', { count: formatNumber(props.row.rejected) })"
					icon="trash"
					@select="emit('deleteRejects')" />
				<FolderMenuItem
					v-if="deleting.state !== 'hidden'"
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
