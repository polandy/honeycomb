<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { ServerRunsApi } from '../hashes/server-runs-poll.ts'
import type { SimilarityFolderRow, SimilarityRun } from '../hashes/similarity-run.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import FolderTree from './FolderTree.vue'
import PageTitleRow from './PageTitleRow.vue'
import ProgressBar from './ProgressBar.vue'
import SimilarityChosenFolders from './SimilarityChosenFolders.vue'
import SimilarityServerRuns from './SimilarityServerRuns.vue'
import { listHashRuns, queueHashRuns } from '../api/hash-runs.ts'
import { outsideRootsNote } from '../folders/folders-text.ts'
import { etaText } from '../hashes/pass-eta.ts'
import { libraryFolders } from '../logic/library-roots.ts'
import { countOfText, jobStatusText } from '../shared/feedback-text.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The Similarity run, kept by the app shell so it goes on while the view is closed (APP-001.34). */
	run: SimilarityRun
	listFolders: (path: string) => Promise<Folder[]>
	/** The library roots; the folders to scan lie inside them while any is set (SETTINGS-001.36). */
	roots?: readonly string[]
	/** The requests of the server runs card (SERIES-011). */
	serverRuns?: ServerRunsApi
}>(), {
	roots: () => [],
	serverRuns: () => ({ list: listHashRuns, queue: queueHashRuns }),
})

const emit = defineEmits<{
	/** Closes the view and goes back to the cull; the run goes on (SERIES-004.26). */
	back: []
}>()

const run = props.run
/** The one library root is chosen from the start, so the scan can begin at once (SETTINGS-001.37). */
if (run.chosen.value.length === 0 && props.roots.length === 1) {
	run.toggle(props.roots[0]!)
}
const offered = async (path: string) => libraryFolders(props.roots, await props.listFolders(path))
const disabledNote = (path: string) => (run.locked.value ? t('honeycomb', 'The folders stay as they are while the run goes.') : outsideRootsNote(props.roots, path))
const going = computed(() => run.status.value === 'running' || run.status.value === 'pausing')
const sections = computed(() => {
	const hashed = run.hashes.progress.value
	const measured = run.sharpness.progress.value
	const hashSection = {
		label: t('honeycomb', 'Similarity'),
		value: hashed.hashed + hashed.failed,
		max: hashed.total,
		eta: run.hashEta.value,
		counts: [
			{ label: t('honeycomb', 'Found'), value: `${hashed.total}${run.hashes.listed.value ? '' : '+'}` },
			{ label: t('honeycomb', 'Hashed'), value: `${hashed.hashed}` },
			{ label: t('honeycomb', 'Failed'), value: `${hashed.failed}` },
			{ label: t('honeycomb', 'Left'), value: `${hashed.total - hashed.hashed - hashed.failed}` },
		],
	}
	const sharpnessSection = {
		label: t('honeycomb', 'Sharpness'),
		value: measured.measured + measured.failed,
		max: measured.total,
		eta: run.sharpnessEta.value,
		counts: [
			{ label: t('honeycomb', 'To measure'), value: `${measured.total}` },
			{ label: t('honeycomb', 'Measured'), value: `${measured.measured}` },
			{ label: t('honeycomb', 'Failed'), value: `${measured.failed}` },
			{ label: t('honeycomb', 'Left'), value: `${measured.total - measured.measured - measured.failed}` },
		],
	}
	return run.measuring.value ? [hashSection, sharpnessSection] : [hashSection]
})
/** Why the run cannot start; null when it can. */
const startBlocked = computed(() => {
	if (run.startable.value) {
		return null
	}
	return run.chosen.value.length === 0 ? t('honeycomb', 'Choose a folder first.') : t('honeycomb', 'Still running')
})
const interruptedText = computed(() => {
	const record = run.interrupted.value
	return record === null ? '' : t('honeycomb', 'The last run stopped when honeycomb was left, at {done} of {total} photos.', { done: record.done, total: record.total })
})

/** The state of a folder row in words (SERIES-004.31). */
function stateText(row: SimilarityFolderRow): string {
	switch (row.state) {
		case 'waiting': return t('honeycomb', 'Waiting')
		case 'working': return t('honeycomb', 'In work')
		case 'done':
		case 'stopped': return jobStatusText(row.state)
		case 'covered': return t('honeycomb', 'Covered by {path}', { path: row.covering! })
	}
}
</script>

<template>
	<div>
		<PageTitleRow class="page-title-row--page-width">
			{{ t('honeycomb', 'Similarity') }}
			<template #actions>
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Back to the cull'))" @click="emit('back')">
					<template #icon>
						<AppIcon name="back" />
					</template>
					{{ t('honeycomb', 'Back to the cull') }}
				</NcButton>
			</template>
		</PageTitleRow>
		<div class="similarity-view page-column">
			<p>{{ t('honeycomb', 'Compares every photo in the chosen folders and their subfolders ahead of the cull, so series show at once on any device. A series is a few shots of one scene that you compare in the cull to choose among; copies of the same shot are found by Duplicates.') }}</p>
			<NcNoteCard v-if="run.interrupted.value !== null" type="info" data-interrupted-run>
				<p>{{ interruptedText }}</p>
				<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Resume run'))" @click="run.resumeInterrupted()">
					{{ t('honeycomb', 'Resume run') }}
				</NcButton>
			</NcNoteCard>
			<FolderTree
				:ticked="run.chosen.value"
				:listFolders="offered"
				:roots="props.roots"
				:disabledNote="disabledNote"
				@toggle="run.toggle" />
			<SimilarityChosenFolders
				:chosen="run.chosen.value"
				:locked="run.locked.value"
				@remove="run.remove"
				@clear="run.clear()" />
			<div class="similarity-view__actions">
				<NcButton
					v-if="!run.locked.value"
					variant="primary"
					v-bind="blockedTip(t('honeycomb', 'Start'), startBlocked)"
					@click="run.start()">
					{{ t('honeycomb', 'Start') }}
				</NcButton>
				<NcButton v-if="going" v-bind="blockedTip(t('honeycomb', 'Pause'), run.status.value === 'pausing' ? t('honeycomb', 'The running step ends first') : null)" @click="run.pause()">
					{{ t('honeycomb', 'Pause') }}
				</NcButton>
				<NcButton
					v-if="run.status.value === 'paused'"
					variant="primary"
					v-bind="tip(t('honeycomb', 'Resume'))"
					@click="run.resume()">
					{{ t('honeycomb', 'Resume') }}
				</NcButton>
				<NcButton v-if="run.locked.value" v-bind="tip(t('honeycomb', 'Stop'))" @click="run.stop()">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton
					v-if="run.locked.value"
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Keep culling'))"
					@click="emit('back')">
					{{ t('honeycomb', 'Keep culling') }}
				</NcButton>
			</div>
			<ul v-if="run.folderRows.value.length > 0" class="similarity-view__folders">
				<li
					v-for="row in run.folderRows.value"
					:key="row.path"
					class="similarity-view__folder"
					data-folder-row>
					<span class="similarity-view__folder-path" translate="no">{{ row.path }}</span>
					<span class="similarity-view__folder-state">{{ stateText(row) }}</span>
					<span v-if="row.state !== 'covered' && row.state !== 'waiting'" class="similarity-view__folder-count">
						{{ countOfText(row.done, row.found, 'photos') }}
					</span>
				</li>
			</ul>
			<template v-if="run.status.value !== 'idle'">
				<template v-for="section in sections" :key="section.label">
					<h3 v-if="sections.length > 1" class="similarity-view__section">
						{{ section.label }}
					</h3>
					<ProgressBar
						class="similarity-view__bar"
						:label="section.label"
						:value="section.value"
						:max="section.max" />
					<p v-if="section.eta !== null && run.locked.value" class="similarity-view__eta">
						{{ etaText(section.eta) }}
					</p>
					<dl class="similarity-view__counts">
						<div v-for="count in section.counts" :key="count.label">
							<dt>{{ count.label }}</dt>
							<dd>{{ count.value }}</dd>
						</div>
					</dl>
				</template>
				<NcNoteCard v-if="run.hashes.problem.value === 'save'" type="error">
					{{ t('honeycomb', 'Could not save the visual hashes. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.hashes.waiting.value !== null" type="info">
					{{ t('honeycomb', 'The server asked for a break: the hashes are saved again in {seconds} s.', { seconds: run.hashes.waiting.value }) }}
				</NcNoteCard>
				<NcNoteCard v-if="run.hashes.problem.value === 'page'" type="error">
					{{ t('honeycomb', 'Could not load the photos. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.status.value === 'stopped'" type="info">
					{{ t('honeycomb', 'Stopped. Start again to go on where it stopped.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.hashes.status.value === 'done'" type="success">
					{{ t('honeycomb', 'Done: every photo in the chosen folders has its similarity.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.measuring.value && run.sharpness.problem.value" type="error">
					{{ t('honeycomb', 'Could not list the series of the chosen folders. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.measuring.value && run.sharpness.status.value === 'done'" type="success">
					{{ t('honeycomb', 'Done: every photo of a series in the chosen folders has its sharpness.') }}
				</NcNoteCard>
				<details v-if="run.hashes.failedPaths.value.length > 0" class="similarity-view__failed">
					<summary v-bind="tip(t('honeycomb', 'Photos that could not be compared'))">
						{{ t('honeycomb', 'Photos that could not be compared') }}
					</summary>
					<ul>
						<li v-for="path in run.hashes.failedPaths.value" :key="path">
							{{ path }}
						</li>
					</ul>
				</details>
			</template>
			<SimilarityServerRuns :chosen="run.chosen.value" :api="props.serverRuns" />
		</div>
	</div>
</template>

<style scoped>
.similarity-view {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.similarity-view__actions {
	display: flex;
	flex-wrap: wrap;
	gap: calc(2 * var(--default-grid-baseline));
}

.similarity-view__folders {
	display: flex;
	flex-direction: column;
	margin: 0;
	padding: 0;
	list-style: none;
}

.similarity-view__folder {
	display: grid;
	grid-template-columns: 1fr auto auto;
	gap: calc(2 * var(--default-grid-baseline));
	padding: var(--default-grid-baseline) 0;
	border-bottom: 1px solid var(--color-border);
	font-variant-numeric: tabular-nums;
}

.similarity-view__folder-path {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.similarity-view__folder-state,
.similarity-view__folder-count,
.similarity-view__eta {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.similarity-view__section {
	margin: 0;
	font-size: 1.1em;
}

.similarity-view__bar {
	width: 100%;
}

.similarity-view__counts {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: calc(2 * var(--default-grid-baseline));
	margin: 0;
}

/* Nextcloud's server styles give dt and dd a width, alignment and padding of their own. */
.similarity-view__counts dt,
.similarity-view__counts dd {
	display: block;
	width: auto;
	margin: 0;
	padding: 0;
	text-align: start;
}

.similarity-view__counts dt {
	color: var(--color-text-maxcontrast);
}

.similarity-view__counts dd {
	font-size: 1.4em;
	font-variant-numeric: tabular-nums;
}

.similarity-view__failed ul {
	max-height: 240px;
	overflow-y: auto;
	color: var(--color-text-maxcontrast);
}
</style>
