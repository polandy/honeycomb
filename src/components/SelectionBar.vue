<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CommonDecision, DecisionIntent } from '../logic/decision-change.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SelectionEdit, SeriesOffer } from '../logic/series-menu.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import ActionBar from './ActionBar.vue'
import AppIcon from './AppIcon.vue'
import DownloadButton from './DownloadButton.vue'
import SeriesMenu from './SeriesMenu.vue'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** What the selected pictures share. */
	common: CommonDecision
	/** How many pictures are selected. */
	selected: number
	/** Why *Move* waits: a move runs; null when it may start. */
	moveBlocked?: string | null
	/** Why *Delete* waits: a selected photo is in flight; null when it may start. */
	deleteBlocked?: string | null
	/** Whether every selected picture is read only (GRID-003.16). */
	readOnly: boolean
	/** What the selection touches, for the *Series…* menu. */
	seriesOffer: SeriesOffer<Picture<ListingEntry>>
	/** Whether an admin protects the originals, which hides *Move* and *Delete* (ADR 0079). */
	originalsProtected?: boolean
	/** How many selected pictures would lose their RAW to *Remove RAWs…* (DELETE-003.16). */
	rawRemovable?: number
	/** Whether a download is being prepared (DOWNLOAD-001.15). */
	downloadBusy?: boolean
}>()

const emit = defineEmits<{ decide: [intent: DecisionIntent], tag: [], move: [], delete: [], removeRaws: [], series: [edit: SelectionEdit], download: [], compare: [] }>()

/** *Compare* opens the two-photo compare on exactly two pictures (SERIES-010.13). */
const COMPARED = 2
</script>

<template>
	<ActionBar
		:common="props.common"
		:disabled="props.selected === 0"
		:readOnly="props.readOnly"
		@decide="emit('decide', $event)"
		@tag="emit('tag')">
		<template #tools>
			<NcButton
				class="selection-bar__compare"
				:disabled="props.selected !== COMPARED"
				:title="t('honeycomb', 'Compare the 2 selected photos side by side')"
				@click="emit('compare')">
				<template #icon>
					<AppIcon name="compare" />
				</template>
				{{ t('honeycomb', 'Compare') }}
			</NcButton>
			<SeriesMenu :offer="props.seriesOffer" @edit="emit('series', $event)" />
			<DownloadButton :disabled="props.selected === 0" :busy="props.downloadBusy ?? false" @download="emit('download')" />
			<NcButton
				v-if="!props.originalsProtected"
				class="selection-bar__remove-raws"
				variant="secondary"
				:disabled="props.selected === 0 || (props.rawRemovable ?? 0) === 0 || (props.deleteBlocked ?? null) !== null"
				:title="props.deleteBlocked ?? undefined"
				@click="emit('removeRaws')">
				<template #icon>
					<AppIcon name="imageBroken" />
				</template>
				{{ t('honeycomb', 'Remove RAWs…') }}
			</NcButton>
		</template>
		<template #end>
			<NcButton
				v-if="!props.originalsProtected"
				:disabled="props.selected === 0 || (props.moveBlocked ?? null) !== null"
				:title="props.moveBlocked ?? undefined"
				@click="emit('move')">
				{{ t('honeycomb', 'Move…') }}
			</NcButton>
			<NcButton
				v-if="!props.originalsProtected"
				variant="error"
				:disabled="props.selected === 0 || (props.deleteBlocked ?? null) !== null"
				:title="props.deleteBlocked ?? undefined"
				@click="emit('delete')">
				{{ t('honeycomb', 'Delete…') }}
			</NcButton>
		</template>
	</ActionBar>
</template>

<style scoped>
/* A phone keeps the icon only, as Download does, and the hidden text names the button (GRID-003.20). */
@container action-bar (max-width: 480px) {
	.selection-bar__compare:disabled,
	.selection-bar__remove-raws {
		padding-inline: 0;
		min-width: 44px;
	}

	.selection-bar__compare:disabled :deep(.button-vue__text),
	.selection-bar__remove-raws :deep(.button-vue__text) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
}
</style>
