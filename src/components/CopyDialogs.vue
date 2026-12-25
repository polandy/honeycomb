<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { CopyFlow } from '../copy/copy-flow.ts'

import { computed, useTemplateRef } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import ConflictChoiceGroup from './ConflictChoiceGroup.vue'
import CopyWhatStep from './CopyWhatStep.vue'
import FolderTree from './FolderTree.vue'
import NewFolder from './NewFolder.vue'
import { createFolder as apiCreateFolder, listFolders as apiListFolders } from '../api/index.ts'
import { COPY_SCOPE } from '../copy/copy-flow.ts'
import { isOutsideLibrary } from '../logic/library-roots.ts'
import { folderName, parentName } from '../logic/move-targets.ts'
import { ENTER_KEY, keyOrigin } from '../shared/dialog-keys.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	flow: CopyFlow
	/** The library roots, which the scope *Library* shows and which tell a target inside from outside the library. */
	roots: readonly string[]
	listFolders?: (path: string) => Promise<Folder[]>
	createFolder?: (parent: string, name: string) => Promise<{ name: string, path: string }>
	container?: string | undefined
}>(), { listFolders: apiListFolders, createFolder: apiCreateFolder, container: undefined })

const flow = props.flow
const STEPS: readonly { step: 1 | 2, label: () => string }[] = [
	{ step: 1, label: () => t('honeycomb', 'Destination') },
	{ step: 2, label: () => t('honeycomb', 'What to copy') },
]
const tree = useTemplateRef('folderTree')
const photos = computed(() => flow.pictures.value?.length ?? 0)
const ticked = computed(() => (flow.target.value === null ? [] : [flow.target.value]))
const files = computed(() => flow.plan.value.files)
const confirmLabel = computed(() => {
	if (flow.busy.value) {
		return t('honeycomb', 'Copying…')
	}
	return flow.step.value === 1
		? t('honeycomb', 'Next: what to copy')
		: n('honeycomb', 'Copy {count} file', 'Copy {count} files', files.value, { count: formatNumber(files.value) }, PLAIN_TEXT)
})
/** Next only needs a target; Copy needs a probe that says writable and room, and a file to copy (MOVE-006.30). */
const confirmBlocked = computed(() => {
	if (flow.busy.value) {
		return t('honeycomb', 'Still running')
	}
	if (flow.step.value === 1) {
		return flow.target.value === null ? t('honeycomb', 'Choose a folder first.') : null
	}
	return flow.ready.value ? null : t('honeycomb', 'Nothing to copy, no room, or the target is not checked yet')
})

/** The folders of the scope: the library's folders only, or every folder of the user's files. */
async function listed(path: string): Promise<Folder[]> {
	const folders = await props.listFolders(path)
	return flow.scope.value === COPY_SCOPE.LIBRARY && path === '' && props.roots.length > 0 ? folders.filter((folder) => !isOutsideLibrary(props.roots, folder.path)) : folders
}

/** Lists the folder just created and chooses it as the target. */
async function onCreated({ parent, path }: { parent: string, path: string }) {
	await tree.value?.reveal(parent)
	flow.choose(path)
}

/** Next goes on a step, Copy starts the job on the last one. */
function onConfirm() {
	if (confirmBlocked.value !== null) {
		return
	}
	if (flow.step.value === 1) {
		flow.next()
	} else {
		fireAndLog(flow.confirm(), 'Could not confirm the copy')
	}
}

/** `1`–`9` choose a recent folder and `Enter` goes on, while a field or button keeps its own keys. */
function onKey(event: KeyboardEvent) {
	const { typing, pressing } = keyOrigin(event)
	if (flow.busy.value || event.defaultPrevented || typing || event.ctrlKey || event.metaKey || event.altKey) {
		return
	}
	if (/^[1-9]$/.test(event.key) && flow.step.value === 1) {
		flow.chooseKey(Number(event.key))
		event.preventDefault()
	} else if (event.key === ENTER_KEY && !pressing) {
		onConfirm()
		event.preventDefault()
	}
}
</script>

<template>
	<ConfirmDialog
		v-if="flow.pictures.value !== null"
		:title="n('honeycomb', 'Copy {count} photo', 'Copy {count} photos', photos, { count: formatNumber(photos) }, PLAIN_TEXT)"
		:confirmLabel="confirmLabel"
		:confirmBlocked="confirmBlocked"
		:container="props.container"
		:back="flow.step.value > 1 && !flow.busy.value"
		:cancel="!flow.busy.value"
		wide
		@back="flow.back()"
		@cancel="flow.close()"
		@confirm="onConfirm()">
		<div class="move-dialog copy-dialog" @keydown="onKey">
			<p v-if="flow.busy.value" class="move-sending">
				{{ t('honeycomb', 'Copying. The copy goes on in Nextcloud if you close or reload this page.') }}
			</p>
			<template v-else>
				<nav class="move-steps" :aria-label="t('honeycomb', 'Steps')">
					<button
						v-for="each in STEPS"
						:key="each.step"
						type="button"
						class="move-steps__step"
						:aria-current="flow.step.value === each.step ? 'step' : undefined"
						v-bind="blockedTip(each.label(), each.step > 1 && flow.target.value === null ? t('honeycomb', 'Choose a folder first.') : null)"
						@click="each.step === 1 ? flow.back() : flow.next()">
						<span class="move-steps__number">{{ each.step }}</span>{{ each.label() }}
					</button>
				</nav>
				<section v-if="flow.step.value === 1" class="copy-dialog__destination">
					<h3>{{ t('honeycomb', 'Folder') }}</h3>
					<div
						v-if="flow.chips.value.length > 0"
						class="move-dialog__to"
						role="group"
						:aria-label="t('honeycomb', 'Recent folders')">
						<button
							v-for="chip in flow.chips.value"
							:key="chip.path"
							type="button"
							class="move-dialog__chip"
							:aria-pressed="flow.target.value === chip.path"
							v-bind="tip(folderName(chip.path), String(chip.key))"
							@click="flow.choose(chip.path)">
							<kbd>{{ chip.key }}</kbd>{{ chip.favourite ? '★ ' : '' }}{{ folderName(chip.path) }}<small>{{ parentName(chip.path) }}</small>
						</button>
					</div>
					<div class="copy-dialog__scope" role="radiogroup" :aria-label="t('honeycomb', 'Show folders of')">
						<button
							type="button"
							role="radio"
							class="copy-dialog__option"
							:aria-checked="flow.scope.value === COPY_SCOPE.LIBRARY"
							v-bind="tip(t('honeycomb', 'Library'))"
							@click="flow.scope.value = COPY_SCOPE.LIBRARY">
							{{ t('honeycomb', 'Library') }}
						</button>
						<button
							type="button"
							role="radio"
							class="copy-dialog__option"
							:aria-checked="flow.scope.value === COPY_SCOPE.ALL"
							v-bind="tip(t('honeycomb', 'All files'))"
							@click="flow.scope.value = COPY_SCOPE.ALL">
							{{ t('honeycomb', 'All files') }}
						</button>
					</div>
					<div class="copy-dialog__tools">
						<NewFolder :parent="flow.target.value ?? ''" :create="props.createFolder" @created="fireAndLog(onCreated($event), 'Could not show the new folder')" />
						<button
							v-if="flow.target.value !== null"
							type="button"
							class="move-dialog__favourite"
							:aria-pressed="flow.favourite.value"
							v-bind="tip(flow.favourite.value ? t('honeycomb', '★ Favourite') : t('honeycomb', '☆ Add to favourites'))"
							@click="flow.toggleFavourite()">
							{{ flow.favourite.value ? t('honeycomb', '★ Favourite') : t('honeycomb', '☆ Add to favourites') }}
						</button>
					</div>
					<div class="copy-dialog__tree">
						<FolderTree
							:key="flow.scope.value"
							ref="folderTree"
							:ticked="ticked"
							:listFolders="listed"
							single
							@toggle="flow.choose($event)" />
					</div>
					<p v-if="flow.target.value !== null" class="copy-dialog__target" role="status">
						<strong>{{ flow.target.value }}</strong>
						<span class="copy-dialog__badge">{{ flow.inLibrary.value ? t('honeycomb', 'Library') : t('honeycomb', 'Outside the library') }}</span>
						<span v-if="flow.readOnly.value" class="copy-dialog__badge copy-dialog__badge--warn">{{ t('honeycomb', 'Read only') }}</span>
					</p>
					<p v-if="flow.readOnly.value" class="move-dialog__missing" role="alert">
						{{ t('honeycomb', 'You may not create files in this folder. Choose another one.') }}
					</p>
					<p v-else-if="flow.target.value !== null && !flow.inLibrary.value" class="move-dialog__hint">
						{{ t('honeycomb', 'This folder is outside the library. honeycomb does not show the copies there; open it in Files.') }}
					</p>
				</section>
				<CopyWhatStep v-else :flow="flow">
					<ConflictChoiceGroup
						:choice="flow.conflict.value"
						:label="t('honeycomb', 'When a name is taken')"
						@choose="flow.conflict.value = $event" />
				</CopyWhatStep>
			</template>
		</div>
	</ConfirmDialog>
</template>

<style scoped src="./move-dialogs.css" />

<style scoped>
.copy-dialog__destination h3 {
	margin: 0 0 calc(var(--default-grid-baseline) * 2);
	font-size: 1em;
}

.copy-dialog__scope {
	display: inline-flex;
	overflow: hidden;
	margin: calc(var(--default-grid-baseline) * 2) 0;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element, var(--border-radius-large));
}

.copy-dialog__option {
	min-width: var(--default-clickable-area);
	min-height: var(--default-clickable-area);
	margin: 0;
	padding: 0 calc(var(--default-grid-baseline) * 3);
	border: 0;
	border-inline-end: 1px solid var(--color-border-maxcontrast);
	border-radius: 0;
	background: transparent;
	color: var(--color-main-text);
}

.copy-dialog__option:last-child {
	border-inline-end: 0;
}

.copy-dialog__option[aria-checked='true'] {
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: bold;
}

.copy-dialog__tools {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: calc(var(--default-grid-baseline) * 2) 0;
}

.copy-dialog__tree {
	max-height: 36vh;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element, var(--border-radius-large));
}

.copy-dialog__target {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: calc(var(--default-grid-baseline) * 2) 0 0;
}

.copy-dialog__badge {
	padding: 0 calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
	font-size: 0.85em;
}

.copy-dialog__badge--warn {
	background: var(--color-warning);
	color: var(--color-warning-text);
}
</style>

<style>
/* Unscoped: the panel is teleported out of this component; a phone gets the full-height sheet of Move… (MOVE-006.36). */
@media only screen and (max-width: 520px) {
	.modal-panel--sheet.modal-mask:has(.copy-dialog) .modal-wrapper .modal-container {
		height: calc(100% - 24px - env(safe-area-inset-top, 0px));
	}

	.modal-panel--sheet.modal-mask:has(.copy-dialog) .dialog__actions button {
		min-height: 44px;
	}
}
</style>
