<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DeleteJob, DeleteJobAction, FolderRow } from '../trash/delete-job.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import ProgressBar from './ProgressBar.vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	job: DeleteJob
	/** A bottom sheet over a scrim, modal, on a phone. */
	phone: boolean
}>()

const panel = computed(() => props.job.panel.value)
const progress = computed(() => props.job.progress.value)
const restoring = computed(() => props.job.phase.value === 'restoring' || props.job.phase.value === 'restored')

/** The icon of a folder row's state; the current folder shows its ring instead. */
const STATE_ICONS = { done: 'check', partial: 'warn', failed: 'warn', queued: 'clock' } as const

/** A folder's state icon, null for the current one. */
const stateIcon = (row: FolderRow) => (row.state === 'current' ? null : STATE_ICONS[row.state])

/** The label of a plain footer action. */
function actionLabel(action: Exclude<DeleteJobAction, 'retry'>): string {
	switch (action) {
		case 'stop':
			return t('honeycomb', 'Stop')
		case 'hide':
			return t('honeycomb', 'Hide')
		case 'restore':
			return props.job.restoreLabel.value
		case 'close':
			return t('honeycomb', 'Close')
		case 'resume':
			return t('honeycomb', 'Resume')
		case 'cancel':
			return t('honeycomb', 'Cancel delete')
	}
}

/** Runs a plain footer action. */
function act(action: Exclude<DeleteJobAction, 'retry'>) {
	switch (action) {
		case 'stop':
			props.job.stop()
			return
		case 'hide':
			props.job.hide()
			return
		case 'restore':
			fireAndLog(props.job.restore(), 'Could not restore the rejected photos')
			return
		case 'resume':
			fireAndLog(props.job.resume(), 'Could not resume the delete')
			return
		case 'close':
		case 'cancel':
			props.job.close()
	}
}

/** *Resume* leads, else the last action unless it is *Hide* or *Cancel delete*. */
function primary(index: number) {
	const action = props.job.actions.value[index]
	return action === 'resume' || (index === props.job.actions.value.length - 1 && action !== 'hide' && action !== 'cancel')
}
</script>

<template>
	<div v-if="props.phone" class="job-panel__scrim" @click="props.job.collapse()" />
	<section
		class="job-panel"
		:class="{ 'job-panel--phone': props.phone }"
		role="dialog"
		:aria-modal="props.phone ? 'true' : 'false'"
		:aria-label="panel.title"
		@keydown.esc="props.job.collapse()">
		<header class="job-panel__head">
			<h2>{{ panel.title }}</h2>
			<NcButton
				class="job-panel__collapse"
				variant="tertiary"
				:aria-label="t('honeycomb', 'Collapse')"
				@click="props.job.collapse()">
				<template #icon>
					<AppIcon name="down" />
				</template>
			</NcButton>
		</header>
		<div class="job-panel__body">
			<div class="job-panel__count">
				{{ panel.count }}
			</div>
			<ProgressBar
				size="full"
				:label="panel.title"
				:value="progress.done"
				:max="progress.total"
				:valueText="panel.count" />
			<div class="job-panel__sub">
				<span>{{ restoring ? t('honeycomb', 'Pairs and sidecars come back together') : panel.moved }}</span>
				<span>{{ panel.timeLeft }}</span>
			</div>
			<p v-if="props.job.phase.value === 'partial'" class="job-panel__callout">
				<AppIcon name="warn" />
				<span>{{ panel.note }}</span>
			</p>
			<p v-for="problem in panel.problems" :key="problem" class="job-panel__callout">
				<AppIcon name="warn" />
				<span>{{ problem }}</span>
			</p>
			<div
				v-if="!restoring"
				role="list"
				:aria-label="t('honeycomb', 'Folders')"
				class="job-panel__folders">
				<div
					v-for="row in panel.folders"
					:key="row.name"
					role="listitem"
					class="job-panel__folder"
					:class="`job-panel__folder--${row.state}`">
					<span class="job-panel__state">
						<AppIcon v-if="stateIcon(row) !== null" :name="stateIcon(row)!" />
						<span v-else class="job-panel__current" />
					</span>
					<span>{{ row.name }}</span>
					<span class="job-panel__folder-count">{{ row.count }}</span>
					<ProgressBar
						class="job-panel__folder-bar"
						size="full"
						:label="`${row.name}: ${row.count}`"
						:value="row.done"
						:max="row.total" />
					<span v-if="row.failed > 0 && row.cause !== ''" class="job-panel__cause">{{ row.cause }}</span>
				</div>
			</div>
			<p v-if="props.job.phase.value !== 'partial' && panel.note !== ''" class="job-panel__note">
				{{ panel.note }}
			</p>
			<p v-if="panel.stayed !== ''" class="job-panel__note job-panel__stayed">
				{{ panel.stayed }}
			</p>
		</div>
		<footer v-if="props.job.actions.value.length > 0" class="job-panel__footer">
			<template v-for="(action, index) in props.job.actions.value" :key="action">
				<BusyButton
					v-if="action === 'retry'"
					:busyLabel="t('honeycomb', 'Listing the failed photos…')"
					:action="props.job.retry">
					{{ t('honeycomb', 'Try again') }}
				</BusyButton>
				<NcButton v-else :variant="primary(index) ? 'primary' : 'secondary'" @click="act(action)">
					{{ actionLabel(action) }}
				</NcButton>
			</template>
		</footer>
	</section>
</template>

<style scoped src="./job-panel.css" />
