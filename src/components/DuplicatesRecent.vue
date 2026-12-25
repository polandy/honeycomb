<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RecentCleanups } from '../duplicates/recent-cleanups.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import BusyButton from './BusyButton.vue'
import { recentEndText, recentRunText, restoreResultText } from '../duplicates/cleanup-run-text.ts'
import { formatDateTime, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The runs of the cleanup log (DUPLICATES-006.18). */
	recent: RecentCleanups
	/** While the admin protects the originals nothing is restored (ADR 0079). */
	originalsProtected?: boolean
}>(), {
	originalsProtected: false,
})
</script>

<template>
	<section
		v-if="props.recent.runs.value.length > 0 || props.recent.failed.value"
		class="duplicates-recent"
		data-recent-cleanups
		:aria-label="t('honeycomb', 'Recent cleanups')">
		<h3 class="duplicates-recent__title">
			{{ t('honeycomb', 'Recent cleanups') }}
		</h3>
		<NcNoteCard v-if="props.recent.failed.value" type="error">
			{{ t('honeycomb', 'Could not load the recent cleanups.') }}
			<NcButton
				variant="tertiary"
				data-recent-retry
				v-bind="tip(t('honeycomb', 'Try again'))"
				@click="props.recent.reload()">
				{{ t('honeycomb', 'Try again') }}
			</NcButton>
		</NcNoteCard>
		<ul class="duplicates-recent__list">
			<li
				v-for="run in props.recent.runs.value"
				:key="run.run"
				class="duplicates-recent__row"
				data-recent-run>
				<span class="duplicates-recent__text">{{ recentRunText(run, formatDateTime) }}</span>
				<BusyButton
					v-if="run.left > 0"
					:busyLabel="t('honeycomb', 'Restoring…')"
					:busy="props.recent.restoring.value === run.run"
					v-bind="blockedTip(t('honeycomb', 'Restore'), props.originalsProtected ? t('honeycomb', 'The administrator protects the originals') : null)"
					data-recent-restore
					@click="props.recent.restore(run.run)">
					{{ t('honeycomb', 'Restore') }}
				</BusyButton>
				<span v-else class="duplicates-recent__end" data-recent-end>{{ recentEndText(run) }}</span>
			</li>
		</ul>
		<p
			v-if="props.recent.lastRestore.value !== null"
			class="duplicates-recent__result"
			role="status"
			data-recent-result>
			{{ props.recent.lastRestore.value.counts === null ? t('honeycomb', 'Could not restore the copies. Try again.') : restoreResultText(props.recent.lastRestore.value.counts) }}
		</p>
	</section>
</template>

<style scoped>
.duplicates-recent {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
	padding: calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.duplicates-recent__title,
.duplicates-recent__result {
	margin: 0;
	font-size: inherit;
}

.duplicates-recent__list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.duplicates-recent__row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
}

.duplicates-recent__text {
	flex: 1;
	min-width: 180px;
	overflow-wrap: anywhere;
}

.duplicates-recent__end {
	color: var(--color-text-maxcontrast);
}
</style>
