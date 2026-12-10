<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LibrarySummary } from '../logic/immich-albums.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import FolderCover from './FolderCover.vue'
import { imageUrl } from '../api/index.ts'
import { photosText, undecidedText } from '../folders/folders-text.ts'
import { percent } from '../logic/folder-row.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The uploads the connection holds when known, shown until the library is counted. */
	total: number | null
	/** The library's numbers, `failed` when it could not be counted, none while it is not counted yet. */
	summary: LibrarySummary | 'failed' | undefined
}>()

const emit = defineEmits<{
	cull: []
}>()

const counted = computed(() => (props.summary === undefined || props.summary === 'failed' || props.summary.assetCount === 0 ? null : props.summary))
const split = computed(() => {
	const each = counted.value
	if (each === null) {
		return []
	}
	return ([['picked', each.picked], ['undecided', each.undecided], ['rejected', each.rejected]] as const)
		.map(([kind, count]) => ({ kind, width: `${percent(count, each.assetCount)}%` }))
})
const name = computed(() => t('honeycomb', 'Library'))
</script>

<template>
	<article class="folder-row" :aria-label="name">
		<FolderCover
			class="folder-row__cover"
			:previews="[]"
			:done="false"
			:imageUrl="imageUrl" />
		<div class="folder-row__head">
			<span class="folder-row__name">{{ name }}</span>
		</div>
		<div class="folder-row__counts">
			<template v-if="counted !== null">
				<span>{{ photosText(counted.assetCount) }}</span>
				<span v-if="counted.undecided > 0">{{ undecidedText(counted.undecided) }}</span>
			</template>
			<span v-else>{{ props.total === null ? t('honeycomb', 'All uploads') : photosText(props.total) }}</span>
		</div>
		<div v-if="counted !== null" class="folder-row__meta">
			<div class="folder-row__split" role="img" :aria-label="photosText(counted.assetCount)">
				<span
					v-for="part in split"
					:key="part.kind"
					:class="`folder-row__split-${part.kind}`"
					:style="{ width: part.width }" />
			</div>
		</div>
		<div class="folder-row__actions">
			<NcButton
				class="folder-row__cull"
				variant="secondary"
				:aria-label="t('honeycomb', 'Cull {name}', { name }, undefined, PLAIN_TEXT)"
				@click="emit('cull')">
				{{ t('honeycomb', 'Cull') }}
			</NcButton>
		</div>
	</article>
</template>

<style scoped src="./folder-row.css" />

<style scoped src="./folder-split.css" />
