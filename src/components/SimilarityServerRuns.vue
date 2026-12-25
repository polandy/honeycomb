<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ServerRunsApi } from '../hashes/server-runs-poll.ts'
import type { Schedule } from '../logic/long-press.ts'

import { generateUrl } from '@nextcloud/router'
import { computed, onMounted, onUnmounted } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import ProgressBar from './ProgressBar.vue'
import { RUN_DONE, serverRunCoverage, serverRunFailedTitle, serverRunText } from '../hashes/server-hash-runs-text.ts'
import { useServerHashRuns } from '../hashes/server-runs-poll.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { CULL_PATH } from '../shared/cull-path.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The folders *Run on the server* queues. */
	chosen: readonly string[]
	api: ServerRunsApi
	schedule?: Schedule
}>(), {
	schedule: () => browserSchedule,
})

const server = useServerHashRuns(props.api, props.schedule)
const runs = server.runs
const cullUrl = generateUrl(CULL_PATH)
const anyDone = computed(() => runs.value.some((run) => run.status === RUN_DONE))

onMounted(() => fireAndLog(server.start(), 'Loading the server hash runs failed'))
onUnmounted(() => server.stop())

/** Queues the chosen folders; the button stays busy until the server answered (SERIES-011.14). */
function runOnServer(): Promise<void> {
	return server.queue(props.chosen)
}
</script>

<template>
	<section class="server-runs" data-server-runs>
		<h3 class="server-runs__title">
			{{ t('honeycomb', 'On the server') }}
		</h3>
		<p class="server-runs__intro">
			{{ t('honeycomb', 'The server computes the similarity of your library folders every hour, with no tab open. It never changes a photo file.') }}
		</p>
		<BusyButton
			data-run-on-server
			:busyLabel="t('honeycomb', 'Queuing…')"
			v-bind="blockedTip(t('honeycomb', 'Run on the server'), props.chosen.length === 0 ? t('honeycomb', 'Choose a folder first.') : null)"
			:action="runOnServer">
			{{ t('honeycomb', 'Run on the server') }}
		</BusyButton>
		<ul v-if="runs.length > 0" class="server-runs__rows">
			<li
				v-for="run in runs"
				:key="run.path"
				class="server-runs__row"
				data-server-run>
				<span class="server-runs__path" translate="no">{{ run.path }}</span>
				<span class="server-runs__state">{{ serverRunText(run) }}</span>
				<p v-if="serverRunCoverage(run) !== null" class="server-runs__detail" data-server-run-coverage>
					{{ serverRunCoverage(run) }}
				</p>
				<details v-if="run.failedPaths.length > 0" class="server-runs__detail">
					<summary v-bind="tip(serverRunFailedTitle(run.failed))">
						{{ serverRunFailedTitle(run.failed) }}
					</summary>
					<ul class="server-runs__failed">
						<li v-for="path in run.failedPaths" :key="path" translate="no">
							{{ path }}
						</li>
					</ul>
				</details>
				<ProgressBar
					class="server-runs__bar"
					:class="{ 'server-runs__bar--idle': run.status !== 'running' }"
					:label="run.path"
					:value="run.hashed + run.failed"
					:max="run.found"
					:indeterminate="run.status === 'running' && !run.listed" />
			</li>
		</ul>
		<p v-if="anyDone" class="server-runs__intro" data-series-in-cull>
			<a :href="cullUrl" v-bind="tip(t('honeycomb', 'Series show in the cull'), undefined, true)">{{ t('honeycomb', 'Series show in the cull') }}</a>
		</p>
		<NcNoteCard v-if="server.problem.value === 'load'" type="error">
			{{ t('honeycomb', 'Could not load the server runs.') }}
		</NcNoteCard>
		<NcNoteCard v-if="server.problem.value === 'queue'" type="error">
			{{ t('honeycomb', 'Could not start the run on the server. Try again.') }}
		</NcNoteCard>
	</section>
</template>

<style scoped>
.server-runs {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: calc(2 * var(--default-grid-baseline));
}

.server-runs__title,
.server-runs__intro {
	margin: 0;
}

.server-runs__title {
	font-size: 1.1em;
}

.server-runs__intro,
.server-runs__state {
	color: var(--color-text-maxcontrast);
}

.server-runs__rows {
	display: flex;
	flex-direction: column;
	width: 100%;
	margin: 0;
	padding: 0;
	list-style: none;
}

/* Each row keeps the bar's column, hidden while not running, so a row never changes its height. */
.server-runs__row {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto 160px;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: var(--default-grid-baseline) 0;
	border-bottom: 1px solid var(--color-border);
	font-variant-numeric: tabular-nums;
}

.server-runs__path {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.server-runs__detail {
	grid-column: 1 / -1;
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.server-runs__failed {
	max-height: 15rem;
	overflow-y: auto;
}

.server-runs__bar--idle {
	visibility: hidden;
}

@media (max-width: 520px) {
	.server-runs__row {
		grid-template-columns: minmax(0, 1fr) auto;
	}

	.server-runs__bar {
		grid-column: 1 / -1;
	}
}
</style>
