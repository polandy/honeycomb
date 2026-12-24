<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { BarAction } from '../logic/action-overflow.ts'
import type { CommonDecision } from '../logic/decision-change.ts'
import type { ColourLabel } from '../logic/decision.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SelectionEdit, SeriesOffer } from '../logic/series-menu.ts'
import type { IconName } from './AppIcon.vue'

import { computed } from 'vue'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCaption from '@nextcloud/vue/components/NcActionCaption'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionSeparator from '@nextcloud/vue/components/NcActionSeparator'
import ActionIcon from './ActionIcon.vue'
import AppIcon from './AppIcon.vue'
import { colourLabelName } from '../cull/colour-labels.ts'
import { vEntry } from '../edit/aria-disabled.ts'
import { pasteSettingsText } from '../edit/copy-text.ts'
import { COMPARED } from '../grid/grid-toolbar.ts'
import { COLOUR_LABELS } from '../logic/decision.ts'
import { menuEntries } from '../logic/series-menu.ts'
import { entryText, seriesCaption } from '../series/series-menu-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The actions that did not fit the bar, rarest first. */
	overflow: readonly BarAction[]
	common: CommonDecision
	/** How many pictures are selected. */
	selected: number
	/** Whether the decisions are greyed (read only, GRID-003.16). */
	decisionsOff: boolean
	moveBlocked: string | null
	copyBlocked: string | null
	deleteBlocked: string | null
	/** Why *Paste settings* cannot run; null when it can. */
	pasteBlocked?: string | null
	rawRemovable: number
	downloadBusy: boolean
	seriesOffer: SeriesOffer<Picture<ListingEntry>>
}>()

const emit = defineEmits<{ label: [label: ColourLabel | null], keepRaw: [], tag: [], download: [], move: [], copy: [], removeRaws: [], series: [edit: SelectionEdit], compare: [], pasteSettings: [] }>()

const ICONS: { readonly [E in SelectionEdit]: IconName } = { new: 'plus', add: 'merge', merge: 'merge', remove: 'minus', done: 'check' }
const has = (action: BarAction) => props.overflow.includes(action)
const pasteOff = computed(() => (props.pasteBlocked ?? null) !== null)
const none = computed(() => props.selected === 0)
const entries = computed(() => menuEntries(props.seriesOffer).map((entry) => ({ ...entry, ...entryText(entry, props.seriesOffer) })))
</script>

<template>
	<NcActions
		v-if="props.overflow.length > 0"
		class="selection-more"
		forceMenu
		variant="secondary"
		:ariaLabel="t('honeycomb', 'More')">
		<template #icon>
			<AppIcon name="more" />
		</template>
		<template v-if="has('label')">
			<NcActionCaption :name="t('honeycomb', 'Colour label')" />
			<NcActionButton
				v-for="label in COLOUR_LABELS"
				:key="label"
				closeAfterClick
				:disabled="props.decisionsOff || none"
				:modelValue="props.common.colourLabel === label"
				@click="emit('label', label)">
				{{ colourLabelName(label) }}
			</NcActionButton>
			<NcActionButton closeAfterClick :disabled="props.decisionsOff || none" @click="emit('label', null)">
				{{ t('honeycomb', 'No label') }}
			</NcActionButton>
			<NcActionSeparator />
		</template>
		<NcActionButton
			v-if="has('keepRaw')"
			closeAfterClick
			:disabled="props.decisionsOff || none || !props.common.canKeepRaw"
			@click="emit('keepRaw')">
			{{ t('honeycomb', 'Keep RAW') }}
		</NcActionButton>
		<NcActionButton
			v-if="has('tags')"
			closeAfterClick
			:disabled="props.decisionsOff || none"
			@click="emit('tag')">
			{{ t('honeycomb', 'Tags') }}
		</NcActionButton>
		<NcActionButton
			v-if="has('download')"
			closeAfterClick
			:disabled="none || props.downloadBusy"
			@click="emit('download')">
			{{ t('honeycomb', 'Download') }}
		</NcActionButton>
		<NcActionButton
			v-if="has('move')"
			closeAfterClick
			:disabled="none || props.moveBlocked !== null"
			:description="props.moveBlocked ?? ''"
			@click="emit('move')">
			{{ t('honeycomb', 'Move…') }}
		</NcActionButton>
		<NcActionButton
			v-if="has('copy')"
			closeAfterClick
			:disabled="none || props.copyBlocked !== null"
			:description="props.copyBlocked ?? ''"
			@click="emit('copy')">
			{{ t('honeycomb', 'Copy…') }}
		</NcActionButton>
		<NcActionButton
			v-if="has('pasteSettings')"
			v-entry="{ tip: tip(props.pasteBlocked ?? pasteSettingsText()), blocked: pasteOff }"
			:class="{ 'selection-more__entry--blocked': pasteOff }"
			:closeAfterClick="!pasteOff"
			:description="props.pasteBlocked ?? ''"
			@click="pasteOff || emit('pasteSettings')">
			{{ pasteSettingsText() }}
		</NcActionButton>
		<NcActionButton
			v-if="has('compare')"
			closeAfterClick
			:disabled="props.selected !== COMPARED"
			@click="emit('compare')">
			{{ t('honeycomb', 'Compare') }}
		</NcActionButton>
		<template v-if="has('series')">
			<NcActionSeparator />
			<NcActionCaption :name="seriesCaption(props.seriesOffer)" />
			<NcActionButton
				v-for="entry in entries"
				:key="entry.edit"
				closeAfterClick
				:disabled="none || entry.blocked !== null"
				:description="entry.description"
				@click="emit('series', entry.edit)">
				<template #icon>
					<ActionIcon :name="ICONS[entry.edit]" />
				</template>
				{{ entry.name }}
			</NcActionButton>
		</template>
		<NcActionButton
			v-if="has('removeRaws')"
			closeAfterClick
			:disabled="none || props.rawRemovable === 0 || props.deleteBlocked !== null"
			:description="props.deleteBlocked ?? ''"
			@click="emit('removeRaws')">
			{{ t('honeycomb', 'Remove RAWs…') }}
		</NcActionButton>
	</NcActions>
</template>

<style scoped>
.selection-more__entry--blocked :deep(button) {
	opacity: .5;
}
</style>
