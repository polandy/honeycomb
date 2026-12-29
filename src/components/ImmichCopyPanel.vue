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
import { removalItemText, removalReasonText } from '../immich/immich-remove-text.ts'
import { restoreReasonText } from '../immich/immich-restore-text.ts'
import { REMOVED } from '../logic/immich-remove-queue.ts'
import { inTrash, isRestore, restoreProgress } from '../logic/immich-restore-queue.ts'
import { n, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	job: ImmichCopyJob
	/** Opens the target folder in Nextcloud Files. */
	openFolder: (path: string) => void
	/** Whether the removal from Immich is offered; off while the admin protects the originals (IMMICH-009.16). */
	removeAllowed?: boolean
	/** Asks to remove the verified photos from Immich (IMMICH-009.2). */
	remove?: () => void
}>()

const job = props.job
const busy = computed(() => job.status.value === 'running' || job.status.value === 'stopping')
const ended = computed(() => job.status.value !== null && !busy.value && job.status.value !== 'paused')
const run = job.run
const shown = computed(() => (run.value !== null && isRestore(run.value) ? restoreProgress(run.value) : job.removal.value) ?? job.progress.value!)
const offer = computed(() => ended.value && run.value === null && job.progress.value!.verified > 0 && props.removeAllowed === true)
const trashed = computed(() => (run.value === null ? 0 : inTrash(run.value)))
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
			v-bind="tip(job.headline.value)"
			@click="job.panelOpen.value = !job.panelOpen.value">
			<span class="immich-copy-panel__headline" role="status">{{ job.headline.value }}</span>
			<span class="immich-copy-panel__detail">{{ job.detail.value }}</span>
		</button>
		<ProgressBar
			:label="run === null ? t('honeycomb', 'Copy to Nextcloud') : isRestore(run) ? t('honeycomb', 'Restore in Immich') : t('honeycomb', 'Remove from Immich')"
			:value="shown.settled"
			:max="Math.max(shown.total, 1)"
			:valueText="n('honeycomb', '{done} of {total} photo', '{done} of {total} photos', shown.total, { done: shown.settled, total: shown.total })" />
		<div v-if="job.panelOpen.value" class="immich-copy-panel__body">
			<p v-if="busy" class="immich-copy-panel__hint">
				{{ run !== null && isRestore(run) ? t('honeycomb', 'You can go on culling. A reload stops the restore; Restore in Immich then takes back the rest.') : t('honeycomb', 'You can go on culling. A reload pauses the copy; the next open offers Resume.') }}
			</p>
			<div v-if="offer" class="immich-copy-panel__remove">
				<h3>{{ t('honeycomb', '4 · Remove from Immich') }}</h3>
				<p>{{ n('honeycomb', '{count} photo has a verified copy in Nextcloud. Nothing has left Immich.', '{count} photos have a verified copy in Nextcloud. Nothing has left Immich.', job.progress.value.verified, { count: job.progress.value.verified }) }}</p>
				<NcButton variant="primary" v-bind="tip(n('honeycomb', 'Remove {count} from Immich…', 'Remove {count} from Immich…', job.progress.value.verified, { count: job.progress.value.verified }))" @click="props.remove?.()">
					{{ n('honeycomb', 'Remove {count} from Immich…', 'Remove {count} from Immich…', job.progress.value.verified, { count: job.progress.value.verified }) }}
				</NcButton>
				<NcButton v-if="!job.queue.value.kept" v-bind="tip(t('honeycomb', 'Keep in Immich'))" @click="job.keep()">
					{{ t('honeycomb', 'Keep in Immich') }}
				</NcButton>
			</div>
			<div v-if="ended && job.removal.value !== null && job.removal.value.removed > 0" class="immich-copy-panel__restore">
				<p v-if="trashed > 0">{{ n('honeycomb', 'Removed {count} photo from Immich. It is in Immich’s trash for 30 days.', 'Removed {count} photos from Immich. They are in Immich’s trash for 30 days.', trashed, { count: trashed }) }}</p>
				<NcButton v-bind="tip(t('honeycomb', 'Restore in Immich'))" @click="job.restore()">
					{{ t('honeycomb', 'Restore in Immich') }}
				</NcButton>
			</div>
			<ul v-if="run !== null" class="immich-copy-panel__rows">
				<li v-for="item in run.items" :key="item.key" :data-removal="item.state">
					<span class="immich-copy-panel__name">{{ item.label }}</span>
					<span class="immich-copy-panel__state">{{ removalItemText(item) }}</span>
					<span v-if="item.reason !== null" class="immich-copy-panel__why">{{ item.state === REMOVED ? restoreReasonText(item.reason) : removalReasonText(item.reason) }}</span>
				</li>
			</ul>
			<ul v-else class="immich-copy-panel__rows">
				<li v-for="item in job.queue.value.items" :key="item.key" :data-state="item.state">
					<span class="immich-copy-panel__name">{{ item.label }}</span>
					<span class="immich-copy-panel__state">{{ copyItemText(item) }}</span>
					<span v-if="item.state === 'failed' && item.reason !== null" class="immich-copy-panel__why">{{ copyReasonText(item.reason) }}</span>
					<code v-else-if="item.path !== null" class="immich-copy-panel__why">/{{ item.path }}</code>
				</li>
			</ul>
			<div class="immich-copy-panel__actions">
				<NcButton v-if="busy" v-bind="blockedTip(t('honeycomb', 'Stop'), job.status.value === 'stopping' ? t('honeycomb', 'The running step ends first') : null)" @click="job.stop()">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton
					v-if="job.status.value === 'paused'"
					variant="primary"
					v-bind="tip(t('honeycomb', 'Resume'))"
					@click="job.resume()">
					{{ t('honeycomb', 'Resume') }}
				</NcButton>
				<NcButton v-if="job.status.value === 'paused'" v-bind="tip(t('honeycomb', 'Stop'))" @click="job.stop()">
					{{ t('honeycomb', 'Stop') }}
				</NcButton>
				<NcButton v-if="ended && job.progress.value.verified > 0" v-bind="tip(t('honeycomb', 'Open folder'))" @click="props.openFolder(job.queue.value.target)">
					{{ t('honeycomb', 'Open folder') }}
				</NcButton>
				<NcButton v-if="ended && run === null && job.progress.value.failed > 0" v-bind="tip(t('honeycomb', 'Try again ({count})', { count: job.progress.value.failed }))" @click="job.again('failed')">
					{{ t('honeycomb', 'Try again ({count})', { count: job.progress.value.failed }) }}
				</NcButton>
				<NcButton v-if="ended && run === null && job.progress.value.notCopied > 0" v-bind="tip(t('honeycomb', 'Copy the rest ({count})', { count: job.progress.value.notCopied }))" @click="job.again('notCopied')">
					{{ t('honeycomb', 'Copy the rest ({count})', { count: job.progress.value.notCopied }) }}
				</NcButton>
				<NcButton v-if="ended && job.removal.value !== null && job.removal.value.kept > 0" v-bind="tip(t('honeycomb', 'Try again ({count})', { count: job.removal.value.kept }))" @click="job.againRemoval('kept')">
					{{ t('honeycomb', 'Try again ({count})', { count: job.removal.value.kept }) }}
				</NcButton>
				<NcButton v-if="ended && job.removal.value !== null && job.removal.value.notRemoved > 0" v-bind="tip(t('honeycomb', 'Remove the rest ({count})', { count: job.removal.value.notRemoved }))" @click="job.againRemoval('notRemoved')">
					{{ t('honeycomb', 'Remove the rest ({count})', { count: job.removal.value.notRemoved }) }}
				</NcButton>
				<NcButton
					v-if="ended"
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Dismiss'))"
					@click="job.dismiss()">
					{{ t('honeycomb', 'Dismiss') }}
				</NcButton>
				<NcButton
					v-if="!ended"
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Hide'))"
					@click="job.panelOpen.value = false">
					{{ t('honeycomb', 'Hide') }}
				</NcButton>
			</div>
		</div>
	</section>
</template>

<style scoped>
.immich-copy-panel {
	/* On a short window the panel scrolls itself so its buttons stay reachable. */
	flex: 0 1 auto;
	min-height: 0;
	max-height: 50%;
	overflow-y: auto;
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

.immich-copy-panel__restore,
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
