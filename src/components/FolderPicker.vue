<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { ListEntries } from '../folders/folder-count.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImmichOnlyOffer } from '../logic/immich-only.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { RecentFolderSet } from '../logic/recent.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { ListedAccess } from '../logic/writability.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import ConfirmDialog from './ConfirmDialog.vue'
import FolderTree from './FolderTree.vue'
import PickerRecentSets from './PickerRecentSets.vue'
import { listEntries as apiListEntries, listFolders as apiListFolders } from '../api/index.ts'
import { useFolderCount } from '../folders/folder-count.ts'
import { outsideRootsNote } from '../folders/folders-text.ts'
import { immichOnlyReason } from '../immich/immich-text.ts'
import { tapFolder } from '../logic/folder-set.ts'
import { ownPhotosMissing } from '../logic/folder-tree.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../logic/pairing.ts'
import { PICTURE_CAP } from '../logic/picture-order.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The folder set of the open cull; null while none is open. */
	current: FolderSet | null
	listFolders?: (path: string) => Promise<Folder[]>
	listEntries?: ListEntries
	/** How the count pairs the files, from the settings. */
	pairing?: PairingSettings
	/** The folder sets culled before, newest first. */
	recent?: readonly RecentFolderSet[]
	/** Whether the footer offers *I only use Immich* while no cull is open (IMMICH-001.21). */
	immichOnly?: ImmichOnlyOffer
	/** The library roots; the folders to open lie inside them while any is set (SETTINGS-001.36). */
	roots?: readonly string[]
	/** The remembered *Include subfolders* a new folder set starts with (the library page's switch). */
	includeSubfolders?: boolean
	/** Whether the admin protects the originals, so nothing is deleted (DELETE-002.48). */
	originalsProtected?: boolean
}>(), {
	roots: () => [],
	includeSubfolders: false,
	originalsProtected: false,
	listFolders: apiListFolders,
	listEntries: apiListEntries,
	pairing: () => DEFAULT_PAIRING_SETTINGS,
	recent: () => [],
	immichOnly: 'none',
})

const emit = defineEmits<{
	confirm: [set: FolderSet, entries: ListingEntry[], access: ListedAccess]
	cancel: []
	openRecent: [position: ResumePosition]
	immichOnly: []
	/** The user turned *Include subfolders*; the choice to remember. */
	'update:includeSubfolders': [on: boolean]
}>()

const set = ref<FolderSet>(props.current ?? { paths: [], subfolders: props.includeSubfolders })
const { count, failed, counting, retry } = useFolderCount(set, props.listEntries, () => props.pairing)
const canCull = computed(() => (count.value?.pictures ?? 0) > 0)
const offersImmichOnly = computed(() => props.current === null && props.immichOnly !== 'none')
const immichOnlyBlocked = computed(() => immichOnlyReason(props.immichOnly))

const summary = computed(() => {
	if (set.value.paths.length === 0) {
		return t('honeycomb', 'Tick one or more folders.')
	}
	if (counting.value) {
		return t('honeycomb', 'Counting photos…')
	}
	if (count.value === null) {
		return ''
	}
	if (count.value.pictures === 0) {
		return t('honeycomb', 'No photos in the ticked folders.')
	}
	const { pictures, folders } = count.value
	return t('honeycomb', '{photos} in {folders}', {
		photos: n('honeycomb', '{count} photo', '{count} photos', pictures, { count: formatNumber(pictures) }),
		folders: n('honeycomb', '{count} folder', '{count} folders', folders, { count: formatNumber(folders) }),
	}, undefined, PLAIN_TEXT)
})

const confirmLabel = computed(() => {
	if (!canCull.value) {
		return t('honeycomb', 'Choose')
	}
	const { pictures } = count.value!
	return n('honeycomb', 'Cull {count} photo', 'Cull {count} photos', pictures, { count: formatNumber(pictures) })
})

/** Whether the ticked folders hold no photos and *Include subfolders* is off, so one tap may find some. */
const offersSubfolders = computed(() => !set.value.subfolders && !counting.value && !failed.value && count.value?.pictures === 0)

/** Whether the folder lists asked for on opening have answered; what follows the tree shows only then, so it never moves under a tap. */
const listed = ref(false)
let listsUnderway = 0

/** Lists the child folders of `path` and notes when the last list underway has answered. */
async function listAndNote(path: string): Promise<Folder[]> {
	listsUnderway++
	try {
		return await props.listFolders(path)
	} finally {
		listsUnderway--
		listed.value ||= listsUnderway === 0
	}
}

/** Ticks, unticks, excludes or includes again a folder. */
function onToggle(path: string) {
	set.value = tapFolder(set.value, path)
}

/** Turns *Include subfolders* on or off, and remembers the choice. */
function onSubfolders(subfolders: boolean) {
	set.value = { ...set.value, subfolders }
	emit('update:includeSubfolders', subfolders)
}

/** Starts a first folder that holds no photos of its own with its subfolders, without remembering that. */
function onPick(folder: Folder) {
	if (!set.value.subfolders && set.value.paths.length === 1 && set.value.paths[0] === folder.path && ownPhotosMissing(folder)) {
		set.value = { ...set.value, subfolders: true }
	}
}

/** Whether the cull was confirmed; the picker stays until the open cull's waiting steps are decided (XMP-008.24). */
const opening = ref(false)

/** Starts the cull of the counted folders. */
function onConfirm() {
	if (canCull.value) {
		opening.value = true
		emit('confirm', set.value, count.value!.entries, count.value!.access)
	}
}
</script>

<template>
	<ConfirmDialog
		class="folder-picker"
		:title="t('honeycomb', 'Choose folders')"
		:confirmLabel="confirmLabel"
		:confirmBlocked="canCull ? null : failed ? t('honeycomb', 'Could not count the photos.') : summary || t('honeycomb', 'Counting photos…')"
		:busyLabel="opening ? t('honeycomb', 'Opening…') : undefined"
		:cancel="!opening"
		@cancel="emit('cancel')"
		@confirm="onConfirm">
		<p v-if="props.current === null" class="folder-picker__intro">
			{{ props.originalsProtected
				? t('honeycomb', 'Choose one or more folders of photos to start culling. Decisions save as you go and can be undone.')
				: t('honeycomb', 'Choose one or more folders of photos to start culling. Decisions save as you go and can be undone; deleting only moves files to the Nextcloud trash bin.') }}
		</p>
		<NcCheckboxRadioSwitch
			class="folder-picker__subfolders"
			type="switch"
			:modelValue="set.subfolders"
			:description="t('honeycomb', 'Any depth. Hidden folders, the trash bin and preview folders are skipped.')"
			v-bind="tip(t('honeycomb', 'Include subfolders'))"
			@update:modelValue="onSubfolders">
			{{ t('honeycomb', 'Include subfolders') }}
		</NcCheckboxRadioSwitch>
		<FolderTree
			:ticked="set.paths"
			:subfolders="set.subfolders"
			:excluded="set.excluded ?? []"
			:listFolders="listAndNote"
			:roots="props.roots"
			:disabledNote="(path) => outsideRootsNote(props.roots, path)"
			@toggle="onToggle"
			@pick="onPick" />
		<NcNoteCard v-if="count?.truncated" type="warning">
			{{ t('honeycomb', 'More than {cap} photos. honeycomb shows the first {cap} by capture time; untick folders to see the rest.', { cap: formatNumber(PICTURE_CAP) }) }}
		</NcNoteCard>
		<section v-if="listed && props.recent.length > 0" class="folder-picker__recent">
			<h3 class="folder-picker__heading">
				{{ t('honeycomb', 'Recent') }}
			</h3>
			<PickerRecentSets :items="props.recent" @open="emit('openRecent', $event)" />
		</section>
		<p v-if="listed && offersImmichOnly && immichOnlyBlocked !== null" class="folder-picker__immich-only-reason">
			{{ immichOnlyBlocked }}
		</p>
		<template #actions>
			<div class="folder-picker__status">
				<p class="folder-picker__count" aria-live="polite">
					{{ summary }}
				</p>
				<NcButton
					v-if="offersSubfolders"
					variant="secondary"
					v-bind="tip(t('honeycomb', 'Turn on Include subfolders'))"
					@click="onSubfolders(true)">
					{{ t('honeycomb', 'Turn on Include subfolders') }}
				</NcButton>
				<span v-if="failed" class="folder-picker__failed">
					{{ t('honeycomb', 'Could not count the photos.') }}
					<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Try again'))" @click="retry">
						{{ t('honeycomb', 'Try again') }}
					</NcButton>
				</span>
			</div>
			<NcButton
				v-if="offersImmichOnly"
				class="folder-picker__immich-only"
				variant="tertiary"
				v-bind="blockedTip(t('honeycomb', 'I only use Immich'), immichOnlyBlocked)"
				@click="emit('immichOnly')">
				{{ t('honeycomb', 'I only use Immich') }}
			</NcButton>
		</template>
	</ConfirmDialog>
</template>

<style scoped>
/* As high as a long list makes it, so the list moves nothing when it arrives; NcModal's max-height caps it. */
.folder-picker.modal-mask :deep(.modal-wrapper .modal-container) {
	height: calc(100% - var(--modal-header-offset, 0px));
}

@media only screen and (max-width: 520px) {
	.folder-picker.modal-mask :deep(.modal-wrapper .modal-container) {
		height: 100%;
	}
}

.folder-picker__intro {
	margin-bottom: calc(2 * var(--default-grid-baseline));
}

.folder-picker__recent {
	margin-top: calc(2 * var(--default-grid-baseline));
	border-top: 1px solid var(--color-border);
}

.folder-picker__heading {
	margin: calc(2 * var(--default-grid-baseline)) 0 var(--default-grid-baseline);
	font-size: inherit;
	font-weight: bold;
}

.folder-picker__subfolders {
	margin-bottom: calc(2 * var(--default-grid-baseline));
}

.folder-picker__subfolders :deep(.checkbox-content__description) {
	color: var(--color-main-text);
}

.folder-picker__immich-only {
	margin-inline-end: auto;
}

.folder-picker__immich-only-reason {
	margin-top: calc(2 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}

.folder-picker__status {
	display: flex;
	flex: 1 0 100%;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline);
}

.folder-picker__count {
	min-height: 1lh;
	color: var(--color-text-maxcontrast);
}

.folder-picker__failed {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	color: var(--color-error-text);
}
</style>
