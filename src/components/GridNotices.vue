<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Picture } from '../logic/pairing.ts'

import { computed } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { subtreeNoticeText } from '../browse/view-text.ts'
import { ambiguousNames } from '../logic/ambiguous-names.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The pictures the grid shows. */
	pictures: readonly Picture<unknown>[]
	/** How many of how many photos the grid shows when the picture cap cut the cull, else null. */
	capped?: { shown: number, total: number } | null
	/** Whether a Similarity run hashes, so the grid does not (SERIES-003.33). */
	hashesPaused?: boolean
	/** The photos of a subtree listed by section, else null (BROWSE-005.1). */
	subtreePhotos?: number | null
}>()

const ambiguous = computed(() => ambiguousNames(props.pictures).map(({ folder, baseName, count }) => ({
	key: `${folder}/${baseName}`,
	text: n('honeycomb', '{count} file shares the name {name}; shown as singles', '{count} files share the name {name}; shown as singles', count, { count: formatNumber(count), name: baseName }, PLAIN_TEXT),
})))

const ambiguousSummary = computed(() => n('honeycomb', '{count} name is shared by several files; shown as singles', '{count} names are shared by several files; shown as singles', ambiguous.value.length, { count: formatNumber(ambiguous.value.length) }, PLAIN_TEXT))

const cappedText = computed(() => props.capped ? t('honeycomb', 'Showing the first {shown} of {total} photos by capture time – pick fewer folders to see the rest', { shown: formatNumber(props.capped.shown), total: formatNumber(props.capped.total) }, undefined, PLAIN_TEXT) : null)
</script>

<template>
	<NcNoteCard
		v-if="props.subtreePhotos != null"
		data-subtree-notice
		type="info"
		:text="subtreeNoticeText(props.subtreePhotos)" />
	<NcNoteCard
		v-if="cappedText !== null"
		data-capped-notice
		type="warning"
		:text="cappedText" />
	<NcNoteCard
		v-if="props.hashesPaused"
		data-hashes-paused-notice
		type="info"
		:text="t('honeycomb', 'While the Similarity run is going, the grid does not compare photos itself.')" />
	<NcNoteCard
		v-if="ambiguous.length > 0"
		data-ambiguous-notice
		type="warning">
		<details>
			<summary v-bind="tip(ambiguousSummary)">
				{{ ambiguousSummary }}
			</summary>
			<ul class="ambiguous-names">
				<li v-for="notice in ambiguous" :key="notice.key">
					{{ notice.text }}
				</li>
			</ul>
		</details>
	</NcNoteCard>
</template>

<style scoped>
.ambiguous-names {
	max-height: 30vh;
	overflow-y: auto;
	margin: 4px 0 0 20px;
	list-style: disc;
}
</style>
