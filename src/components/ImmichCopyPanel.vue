<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichCopyJob } from '../immich/immich-copy-job.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ProgressBar from './ProgressBar.vue'
import { copyItemText, copyReasonText } from '../immich/immich-copy-text.ts'
import { n, t } from '../shared/l10n.ts'

const props = defineProps<{
	job: ImmichCopyJob
	/** Opens the target folder in Nextcloud Files. */
	openFolder: (path: string) => void
}>()

const job = props.job
const busy = computed(() => job.status.value === 'running' || job.status.value === 'stopping')
const ended = computed(() => job.status.value !== null && !busy.value && job.status.value !== 'paused')
const tone = computed(() => (job.status.value === 'partial' || job.status.value === 'stopped' || job.status.value === 'failed' ? 'warn' : job.status.value === 'done' ? 'ok' : ''))
</script>

<template>
	<section
		v-if="job.queue.value !== null && job.progress.value !== null"
		class="immich-copy-panel"
		:class="tone && `immich-copy-panel--${tone}`"
		:aria-label="t('honeycomb', 'Move to Nextcloud')">
		<button
			type="button"
			class="immich-copy-panel__strip"
			:aria-expanded="job.panelOpen.value"
			@click="job.panelOpen.value = !job.panelOpen.value">
			<span class="immich-copy-panel__headline" role="status">{{ job.headline.value }}</span>
			<span class="immich-copy-panel__detail">{{ job.detail.value }}</span>
		</button>
		<ProgressBar
			:label="t('honeycomb', 'Copy to Nextcloud')"
			:value="job.progress.value.settled"
			:max="Math.max(job.progress.value.total, 1)"
			:valueText="n('honeycomb', '{done} of {total} photo', '{done} of {total} photos', job.progress.value.total, { done: job.progress.value.settled, total: job.progress.value.total })" />
		<div v-if="job.panelOpen.value" class="immich-copy-panel__body">
			<p v-if="busy" class="immich-copy-panel__hint">
				{{ t('honeycomb', 'You can go on culling. A reload pauses the copy; the next open offers Resume.') }}
			</p>
			<div v-if="ended && job.progress.value.verified > 0" class="immich-copy-panel__remove">
				<h3>{{ t('honeycomb', '4 · Remove from Immich') }}</h3>
				<p>{{ n('honeycomb', '{count} photo has a verified copy in Nextcloud. Nothing has left Immich.', '{count} photos have a verified copy in Nextcloud. Nothing has left Immich.', job.progress.value.verified, { count: job.progress.value.verified }) }}</p>
				<NcButton disabled>
					{{ n('honeycomb', 'Remove {count} from Immich…', 'Remove {count} from Immich…', job.progress.value.verified, { count: job.progress.value.verified }) }}
				</NcButton>
				<small>{{ t('honeycomb', 'Comes in the next phase; the photos stay in Immich.') }}</small>
			</div>
			<ul class="immich-copy-panel__rows">
				<li v-for="item in job.queue.value.items" :key="item.key" :data-state="item.state">
					<span class="immich-copy-panel__name">{{ item.label }}</span>
					<span class="immich-copy-panel__state">{{ copyItemText(item) }}</span>
					<span v-if="item.state === 'failed' && item.reason !== null" class="immich-copy-panel__why">{{ copyReasonText(item.reason) }}</span>
					<code v-else-if="item.path !== null" class="immich-copy-panel__why">/{{ item.path }}</code>
				</li>
			</ul>
			<div class="immich-copy-panel__actions">
				<NcButton v-if="busy" :disabled="job.status.value === 'stopping'" @click="job.stop()">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton v-if="job.status.value === 'paused'" variant="primary" @click="job.resume()">
					{{ t('honeycomb', 'Resume') }}
				</NcButton>
				<NcButton v-if="job.status.value === 'paused'" @click="job.stop()">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton v-if="ended && job.progress.value.verified > 0" @click="props.openFolder(job.queue.value.target)">
					{{ t('honeycomb', 'Open folder') }}
				</NcButton>
				<NcButton v-if="ended && job.progress.value.failed > 0" @click="job.again('failed')">
					{{ t('honeycomb', 'Try again ({count})', { count: job.progress.value.failed }) }}
				</NcButton>
				<NcButton v-if="ended && job.progress.value.notCopied > 0" @click="job.again('notCopied')">
					{{ t('honeycomb', 'Copy the rest ({count})', { count: job.progress.value.notCopied }) }}
				</NcButton>
				<NcButton v-if="ended" variant="tertiary" @click="job.dismiss()">
					{{ t('honeycomb', 'Dismiss') }}
				</NcButton>
				<NcButton v-if="!ended" variant="tertiary" @click="job.panelOpen.value = false">
					{{ t('honeycomb', 'Hide') }}
				</NcButton>
			</div>
		</div>
	</section>
</template>

<style scoped>
.immich-copy-panel {
	margin: calc(var(--default-grid-baseline) * 2);
	padding: calc(var(--default-grid-baseline) * 2);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
}

.immich-copy-panel--ok {
	border-color: var(--color-success);
}

.immich-copy-panel--warn {
	border-color: var(--color-warning);
}

.immich-copy-panel__strip {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	width: 100%;
	text-align: start;
	background: none;
	border: none;
}

.immich-copy-panel__headline {
	font-weight: bold;
}

.immich-copy-panel__detail,
.immich-copy-panel__hint,
.immich-copy-panel__why {
	color: var(--color-text-maxcontrast);
	overflow-wrap: anywhere;
}

.immich-copy-panel__rows {
	margin: calc(var(--default-grid-baseline) * 2) 0;
	padding: 0;
	max-height: 40vh;
	overflow-y: auto;
	list-style: none;
}

.immich-copy-panel__rows li {
	display: grid;
	grid-template-columns: 1fr auto;
	gap: 2px calc(var(--default-grid-baseline) * 2);
	padding: var(--default-grid-baseline) 0;
	border-bottom: 1px solid var(--color-border);
}

.immich-copy-panel__why {
	grid-column: 1 / -1;
}

.immich-copy-panel__remove {
	padding: calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-large);
	background: var(--color-background-hover);
}

.immich-copy-panel__remove h3 {
	margin-top: 0;
	font-size: 1em;
}

.immich-copy-panel__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
