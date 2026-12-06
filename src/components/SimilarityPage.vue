<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { HashRunSeams } from '../hashes/hash-run.ts'
import type { SharpnessRunSeams } from '../hashes/sharpness-run.ts'
import type { PageNavigationSeams } from './PageLayout.vue'

import { generateUrl } from '@nextcloud/router'
import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AppIcon from './AppIcon.vue'
import FolderTree from './FolderTree.vue'
import PageLayout from './PageLayout.vue'
import ProgressBar from './ProgressBar.vue'
import { outsideRootsNote } from '../folders/folders-text.ts'
import { useHashRun } from '../hashes/hash-run.ts'
import { etaText, useRunEta } from '../hashes/pass-eta.ts'
import { useSharpnessRun } from '../hashes/sharpness-run.ts'
import { libraryFolders } from '../logic/library-roots.ts'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	seams: HashRunSeams
	/** The seams of the sharpness pass after the hashes (SERIES-004.17). */
	sharpness: SharpnessRunSeams
	listFolders: (path: string) => Promise<Folder[]>
	/** The library roots; the folders to scan lie inside them while any is set (SETTINGS-001.36). */
	roots?: readonly string[]
	/** The navigation's seams (APP-001.25). */
	navigation: PageNavigationSeams
	/** The clock in milliseconds that times the estimate. */
	now: () => number
}>(), {
	roots: () => [],
})

const run = useHashRun(props.seams)
const sharpness = useSharpnessRun(props.sharpness)
/** The one library root is chosen from the start, so the scan can begin at once (SETTINGS-001.37). */
const chosen = ref<string | null>(props.roots.length === 1 ? props.roots[0]! : null)
const offered = async (path: string) => libraryFolders(props.roots, await props.listFolders(path))
const started = ref('')
const hashing = computed(() => run.status.value === 'running' || run.status.value === 'pausing')
const measuring = computed(() => run.status.value === 'done' && sharpness.status.value !== 'idle')
const busy = computed(() => hashing.value || (measuring.value && sharpness.status.value === 'running'))
const paused = computed(() => run.status.value === 'paused' || (measuring.value && sharpness.status.value === 'paused'))
const cancelled = computed(() => run.status.value === 'cancelled' || (measuring.value && sharpness.status.value === 'cancelled'))
const hashEta = useRunEta({
	now: props.now,
	done: computed(() => run.progress.value.hashed + run.progress.value.failed),
	total: computed(() => run.progress.value.total),
	final: run.listed,
	active: hashing,
})
const sharpnessEta = useRunEta({
	now: props.now,
	done: computed(() => sharpness.progress.value.measured + sharpness.progress.value.failed),
	total: computed(() => sharpness.progress.value.total),
	final: computed(() => true),
	active: computed(() => sharpness.status.value === 'running'),
})
const sections = computed(() => {
	const hashed = run.progress.value
	const measured = sharpness.progress.value
	const hashSection = {
		label: t('honeycomb', 'Similarity'),
		value: hashed.hashed + hashed.failed,
		max: hashed.total,
		eta: hashEta.value,
		counts: [
			{ label: t('honeycomb', 'Found'), value: `${hashed.total}${run.listed.value ? '' : '+'}` },
			{ label: t('honeycomb', 'Hashed'), value: `${hashed.hashed}` },
			{ label: t('honeycomb', 'Failed'), value: `${hashed.failed}` },
			{ label: t('honeycomb', 'Left'), value: `${hashed.total - hashed.hashed - hashed.failed}` },
		],
	}
	const sharpnessSection = {
		label: t('honeycomb', 'Sharpness'),
		value: measured.measured + measured.failed,
		max: measured.total,
		eta: sharpnessEta.value,
		counts: [
			{ label: t('honeycomb', 'To measure'), value: `${measured.total}` },
			{ label: t('honeycomb', 'Measured'), value: `${measured.measured}` },
			{ label: t('honeycomb', 'Failed'), value: `${measured.failed}` },
			{ label: t('honeycomb', 'Left'), value: `${measured.total - measured.measured - measured.failed}` },
		],
	}
	return measuring.value ? [hashSection, sharpnessSection] : [hashSection]
})
const cullUrl = generateUrl('/apps/honeycomb/')

watch(() => run.status.value, (status) => {
	if (status === 'done') {
		sharpness.start(started.value)
	}
})

/** Chooses a folder, or lets go of the chosen one. */
function choose(path: string) {
	chosen.value = chosen.value === path ? null : path
}

/** Starts the hashes of the chosen folder; the sharpness follows once they are done. */
function start() {
	started.value = chosen.value!
	run.start(started.value)
}

/** Pauses the pass that runs. */
function pause() {
	if (hashing.value) {
		run.pause()
	} else {
		sharpness.pause()
	}
}

/** Ends the pass that runs or paused; saved work stays. */
function cancel() {
	if (run.status.value === 'done') {
		sharpness.cancel()
	} else {
		run.cancel()
	}
}

/** Resumes the pass that paused. */
function resume() {
	if (run.status.value === 'paused') {
		run.resume()
	} else {
		sharpness.resume()
	}
}
</script>

<template>
	<PageLayout page="similarity" :seams="props.navigation" wide>
		<template #actions>
			<NcButton variant="tertiary" :href="cullUrl">
				<template #icon>
					<AppIcon name="back" />
				</template>
				{{ t('honeycomb', 'Back to the cull') }}
			</NcButton>
		</template>
		<div class="page-column similarity-page">
			<p>{{ t('honeycomb', 'Compares every photo in a folder and its subfolders ahead of the cull, so series show at once on any device.') }}</p>
			<p v-if="chosen !== null">
				{{ t('honeycomb', 'Folder: {path}', { path: chosen }) }}
			</p>
			<FolderTree
				:ticked="chosen === null ? [] : [chosen]"
				:listFolders="offered"
				:roots="props.roots"
				:disabledNote="(path) => outsideRootsNote(props.roots, path)"
				single
				@toggle="choose" />
			<div class="similarity-page__actions">
				<NcButton
					v-if="!busy && !paused"
					variant="primary"
					:disabled="chosen === null"
					@click="start">
					{{ t('honeycomb', 'Start') }}
				</NcButton>
				<NcButton v-if="busy" :disabled="run.status.value === 'pausing'" @click="pause">
					{{ t('honeycomb', 'Pause') }}
				</NcButton>
				<NcButton v-if="paused" variant="primary" @click="resume">
					{{ t('honeycomb', 'Resume') }}
				</NcButton>
				<NcButton v-if="busy || paused" @click="cancel">
					{{ t('honeycomb', 'Cancel') }}
				</NcButton>
				<NcButton
					v-if="busy || paused"
					class="similarity-page__keep"
					variant="tertiary"
					:href="cullUrl"
					target="_blank"
					rel="noopener">
					{{ t('honeycomb', 'Keep culling') }}
				</NcButton>
			</div>
			<template v-if="run.status.value !== 'idle'">
				<template v-for="section in sections" :key="section.label">
					<h3 v-if="sections.length > 1" class="similarity-page__section">
						{{ section.label }}
					</h3>
					<ProgressBar
						class="similarity-page__bar"
						:label="section.label"
						:value="section.value"
						:max="section.max" />
					<p v-if="section.eta !== null && (busy || paused)" class="similarity-page__eta">
						{{ etaText(section.eta) }}
					</p>
					<dl class="similarity-page__counts">
						<div v-for="count in section.counts" :key="count.label">
							<dt>{{ count.label }}</dt>
							<dd>{{ count.value }}</dd>
						</div>
					</dl>
				</template>
				<NcNoteCard v-if="run.problem.value === 'save'" type="error">
					{{ t('honeycomb', 'Could not save the visual hashes. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.waiting.value !== null" type="info">
					{{ t('honeycomb', 'The server asked for a break: the hashes are saved again in {seconds} s.', { seconds: run.waiting.value }) }}
				</NcNoteCard>
				<NcNoteCard v-if="run.problem.value === 'page'" type="error">
					{{ t('honeycomb', 'Could not load the photos. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="cancelled" type="info">
					{{ t('honeycomb', 'Cancelled. Start again to go on where it stopped.') }}
				</NcNoteCard>
				<NcNoteCard v-if="run.status.value === 'done'" type="success">
					{{ t('honeycomb', 'Done: every photo in this folder has its similarity.') }}
				</NcNoteCard>
				<NcNoteCard v-if="measuring && sharpness.problem.value" type="error">
					{{ t('honeycomb', 'Could not list the series of this folder. Resume to try again.') }}
				</NcNoteCard>
				<NcNoteCard v-if="measuring && sharpness.status.value === 'done'" type="success">
					{{ t('honeycomb', 'Done: every photo of a series in this folder has its sharpness.') }}
				</NcNoteCard>
				<details v-if="run.failedPaths.value.length > 0" class="similarity-page__failed">
					<summary>{{ t('honeycomb', 'Photos that could not be compared') }}</summary>
					<ul>
						<li v-for="path in run.failedPaths.value" :key="path">
							{{ path }}
						</li>
					</ul>
				</details>
			</template>
		</div>
	</PageLayout>
</template>

<style scoped>
.similarity-page {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.similarity-page__actions {
	display: flex;
	gap: calc(2 * var(--default-grid-baseline));
}

.similarity-page__section {
	margin: 0;
	font-size: 1.1em;
}

.similarity-page__eta {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.similarity-page__bar {
	width: 100%;
}

.similarity-page__counts {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: calc(2 * var(--default-grid-baseline));
	margin: 0;
}

/* Nextcloud's server styles give dt and dd a width, alignment and padding of their own. */
.similarity-page__counts dt,
.similarity-page__counts dd {
	display: block;
	width: auto;
	margin: 0;
	padding: 0;
	text-align: start;
}

.similarity-page__counts dt {
	color: var(--color-text-maxcontrast);
}

.similarity-page__counts dd {
	font-size: 1.4em;
	font-variant-numeric: tabular-nums;
}

.similarity-page__failed ul {
	max-height: 240px;
	overflow-y: auto;
	color: var(--color-text-maxcontrast);
}
</style>
