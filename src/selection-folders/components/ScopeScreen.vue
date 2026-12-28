<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../../api/index.ts'
import type { ScopeStart } from '../folder-menu.ts'
import type { SelectionFoldersApi } from '../register.ts'
import type { Candidate, ScanPlace } from '../selection-folders-api.ts'

import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import FolderTree from '../../components/FolderTree.vue'
import FolderPlace from './FolderPlace.vue'
import { fireAndLog } from '../../shared/fire-and-log.ts'
import { logger } from '../../shared/logger.ts'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { SCOPE_START } from '../folder-menu.ts'
import { compareFolderPaths, folderPlace, matchesFolderQuery } from '../folder-place.ts'
import { readAheadText } from '../read-ahead-text.ts'
import { kindText } from '../selection-folders-kind-text.ts'
import { addFailedText, addFolderText, candidatesFailedText, clearFilterText, doubtfulText, filterFoldersText, foundText, noCandidatesText, noFolderMatchesText, photosText, scanButtonText, selectAllText, selectNoneText, tickOneText, tryAgainText } from '../selection-folders-text.ts'
import { FOLDER_KIND } from '../trip-tag.ts'

const props = defineProps<{
	api: Pick<SelectionFoldersApi, 'candidates' | 'folder' | 'readAhead'>
	listFolders: (path: string) => Promise<Folder[]>
	/** The folders of the last scan, ticked again. */
	scanned: readonly number[]
	/** The folder menu's start: only that folder ticked, or the candidates inside it shown (SELFOLDERS-001.13). */
	start?: ScopeStart | null
}>()

const emit = defineEmits<{
	/** Scans the ticked folders. */
	scan: [folderIds: number[]]
	/** The candidates are read and a start's focus has landed, or the read failed. */
	placed: []
}>()

const state = ref<'loading' | 'ready' | 'failed'>('loading')
const candidates = ref<Candidate[]>([])
const ticked = ref(new Set<number>())
const picking = ref(false)
const addFailed = ref(false)
const ahead = ref<ScanPlace | null>(null)
const query = ref('')
/** True while the scan button holds a focus set by the screen, which :focus-visible does not show after a click. */
const ringed = ref(false)
const scanButton = useTemplateRef<{ $el: HTMLElement }>('scanButton')
const shown = computed(() => candidates.value.filter((candidate) => matchesFolderQuery(candidate.path, query.value)))
const tickedCount = computed(() => candidates.value.filter((candidate) => ticked.value.has(candidate.folderId)).length)

/** Whether the candidates were read, so a later start applies on its own. */
let read = false

/** Loads the candidates; only the folders of the last scan start ticked (SELFOLDERS-001.2). */
async function load() {
	state.value = 'loading'
	try {
		const found = [...await props.api.candidates()].sort((a, b) => compareFolderPaths(a.path, b.path))
		candidates.value = found
		ticked.value = new Set(props.start ? [] : found.filter((candidate) => props.scanned.includes(candidate.folderId)).map((candidate) => candidate.folderId))
		state.value = 'ready'
		read = true
		await startAt(props.start ?? null)
	} catch (error) {
		logger.error('Could not load the selection-folder candidates.', { error })
		state.value = 'failed'
	}
	emit('placed')
}

/** Ticks only the started folder and focuses the scan button, or filters to the candidates inside it (SELFOLDERS-001.13). */
async function startAt(start: ScopeStart | null) {
	if (start?.mode === SCOPE_START.INSIDE) {
		query.value = start.path
	} else if (start?.mode === SCOPE_START.ONLY) {
		const listed = candidates.value.find((candidate) => candidate.path === start.path)
		if (listed === undefined) {
			await add(start.path)
		} else {
			ticked.value = new Set([listed.folderId])
		}
		await nextTick()
		ringed.value = true
		await nextTick()
		scanButton.value?.$el.focus()
	}
}

/** Ticks or unticks a folder. */
function toggle(folderId: number) {
	const next = new Set(ticked.value)
	if (!next.delete(folderId)) {
		next.add(folderId)
	}
	ticked.value = next
}

/** Ticks or unticks every row the filter shows (SELFOLDERS-001.12). */
function tickShown(on: boolean) {
	const next = new Set(ticked.value)
	for (const candidate of shown.value) {
		if (on) {
			next.add(candidate.folderId)
		} else {
			next.delete(candidate.folderId)
		}
	}
	ticked.value = next
}

/** Adds the chosen folder ticked, or ticks it when it is listed (SELFOLDERS-001.3). */
async function add(path: string) {
	picking.value = false
	addFailed.value = false
	try {
		const folder = await props.api.folder(path)
		if (!candidates.value.some((candidate) => candidate.folderId === folder.folderId)) {
			candidates.value = [...candidates.value, folder].sort((a, b) => compareFolderPaths(a.path, b.path))
		}
		ticked.value = new Set([...ticked.value, folder.folderId])
		state.value = 'ready'
	} catch (error) {
		logger.error('Could not add the folder.', { error })
		addFailed.value = true
	}
}

/** Scans the ticked folders, the filtered-out ones too. */
function scan() {
	emit('scan', candidates.value.filter((candidate) => ticked.value.has(candidate.folderId)).map((candidate) => candidate.folderId))
}

/** Applies a start that arrives once the candidates are read, as the hand-off from the loupe does (SELFOLDERS-001.14). */
async function restart(start: ScopeStart) {
	ticked.value = new Set()
	try {
		await startAt(start)
	} finally {
		emit('placed')
	}
}

/** Reads how far the reading ahead is, once; a failure is only logged (SELFOLDERS-002.34). */
async function loadAhead() {
	ahead.value = await props.api.readAhead()
}

onMounted(load)
onMounted(() => fireAndLog(loadAhead(), 'load how far the reading ahead is'))
watch(() => props.start, (start) => {
	if (start && read) {
		fireAndLog(restart(start), 'start the selection-folder scope')
	}
})
</script>

<template>
	<section class="scope-screen">
		<ul
			v-if="state === 'loading'"
			class="scope-screen__skeleton"
			aria-busy="true"
			data-skeleton>
			<li v-for="row in 4" :key="row" />
		</ul>
		<NcEmptyContent v-else-if="state === 'failed'" :name="candidatesFailedText()">
			<template #action>
				<NcButton variant="primary" v-bind="tip(tryAgainText())" @click="load">
					{{ tryAgainText() }}
				</NcButton>
			</template>
		</NcEmptyContent>
		<template v-else>
			<NcEmptyContent v-if="candidates.length === 0" :name="noCandidatesText()" />
			<template v-else>
				<p class="scope-screen__found">
					{{ foundText(candidates.length) }}
				</p>
				<p v-if="ahead" class="scope-screen__ahead">
					{{ readAheadText(ahead) }}
				</p>
				<NcTextField
					v-model="query"
					class="scope-screen__filter"
					:label="filterFoldersText()"
					:showTrailingButton="query !== ''"
					@trailingButtonClick="query = ''" />
				<p v-if="shown.length === 0" class="scope-screen__no-match">
					{{ noFolderMatchesText() }}
					<NcButton variant="tertiary" v-bind="tip(clearFilterText())" @click="query = ''">
						{{ clearFilterText() }}
					</NcButton>
				</p>
				<div class="scope-screen__bulk">
					<NcButton variant="tertiary" v-bind="blockedTip(selectAllText(), shown.length === 0 ? noFolderMatchesText() : null)" @click="tickShown(true)">
						{{ selectAllText() }}
					</NcButton>
					<NcButton variant="tertiary" v-bind="blockedTip(selectNoneText(), shown.length === 0 ? noFolderMatchesText() : null)" @click="tickShown(false)">
						{{ selectNoneText() }}
					</NcButton>
				</div>
				<ul class="scope-screen__list">
					<li
						v-for="candidate in shown"
						:key="candidate.folderId"
						class="scope-screen__row"
						:data-folder="candidate.path">
						<NcCheckboxRadioSwitch :modelValue="ticked.has(candidate.folderId)" v-bind="tip(folderPlace(candidate.path).full)" @update:modelValue="toggle(candidate.folderId)">
							<FolderPlace :path="candidate.path" />
						</NcCheckboxRadioSwitch>
						<span class="scope-screen__facts">
							{{ photosText(candidate.photos) }}<template v-if="candidate.kind === 'doubtful'"> · {{ doubtfulText() }}</template><template v-else-if="candidate.kind === FOLDER_KIND.SLIDESHOW"> · {{ kindText(candidate.kind) }}</template>
						</span>
					</li>
				</ul>
			</template>
		</template>
		<template v-if="state !== 'loading'">
			<NcNoteCard v-if="addFailed" type="error">
				{{ addFailedText() }}
			</NcNoteCard>
			<FolderTree
				v-if="picking"
				:ticked="[]"
				:listFolders="props.listFolders"
				single
				@toggle="add" />
			<div class="scope-screen__actions">
				<NcButton :pressed="picking" v-bind="tip(addFolderText())" @click="picking = !picking">
					{{ addFolderText() }}
				</NcButton>
				<NcButton
					v-if="state === 'ready'"
					ref="scanButton"
					variant="primary"
					:class="{ 'scope-screen__scan--ringed': ringed }"
					v-bind="blockedTip(scanButtonText(tickedCount), tickedCount === 0 ? tickOneText() : null)"
					:aria-describedby="tickedCount === 0 ? 'scope-screen-reason' : undefined"
					@blur="ringed = false"
					@click="scan">
					{{ scanButtonText(tickedCount) }}
				</NcButton>
			</div>
			<p v-if="state === 'ready' && tickedCount === 0" id="scope-screen-reason" class="scope-screen__reason">
				{{ tickOneText() }}
			</p>
		</template>
	</section>
</template>

<style scoped>
.scope-screen__scan--ringed:focus {
	outline: 2px solid var(--color-main-text);
	outline-offset: 2px;
}

.scope-screen {
	min-width: 0;
}

.scope-screen__list,
.scope-screen__skeleton {
	list-style: none;
	margin: 0;
	padding: 0;
}

.scope-screen__row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0 12px;
	min-height: var(--default-clickable-area);
	border-bottom: 1px solid var(--color-border);
}

.scope-screen__row :deep(.checkbox-radio-switch) {
	min-width: 0;
	max-width: 100%;
}

/* The label sets flex-shrink 0 on all it holds; its text must still fit the row. */
.scope-screen__row :deep(.checkbox-content__wrapper) {
	flex-shrink: 1;
	min-width: 0;
}

.scope-screen__bulk {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-bottom: 4px;
}

.scope-screen__filter {
	margin-bottom: 8px;
}

.scope-screen__facts,
.scope-screen__no-match,
.scope-screen__found,
.scope-screen__ahead,
.scope-screen__reason {
	color: var(--color-text-maxcontrast);
}

.scope-screen__skeleton li {
	height: var(--default-clickable-area);
	margin-bottom: 4px;
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-background-dark);
}

.scope-screen__actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 12px;
}
</style>
