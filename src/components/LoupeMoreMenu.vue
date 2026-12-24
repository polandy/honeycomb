<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'
import type { TurnDirection } from '../logic/orientation.ts'

import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCheckbox from '@nextcloud/vue/components/NcActionCheckbox'
import NcActions from '@nextcloud/vue/components/NcActions'
import ActionIcon from './ActionIcon.vue'
import AppIcon from './AppIcon.vue'
import { switchViewLabel } from '../browse/view-text.ts'
import { preparingDownloadText } from '../download/download-text.ts'
import { useEditEntry } from '../edit/edit-button.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** Whether the source offers *Move* (IMMICH-002.17). */
	movable: boolean
	/** Whether the source offers *Download* (DOWNLOAD-001.13). */
	downloadable: boolean
	/** Whether the source offers *Rotate left* and *Rotate right* (LOUPE-004.1). */
	rotatable?: boolean
	/** Whether a download is being prepared, which disables its entries (DOWNLOAD-001.15). */
	downloadBusy?: boolean
	filmstripOpen: boolean
	/** Whether the large flag buttons show. */
	flagButtonsShown: boolean
	/** Whether fullscreen is on, or null where the header keeps its own button for it. */
	fullscreen?: boolean | null
	/** Whether Nextcloud's navigation shows, or null where the header keeps its own button for it. */
	navigationShown?: boolean | null
	/** The names of the series' other photos, each offered for the two-photo compare (SERIES-010.13). */
	compareWith?: readonly string[]
	/** Whether the source looks up copies and similar photos (LOUPE-001.44). */
	lookalikes?: boolean
	/** The shown view, to offer the other one; null where the page has no views (BROWSE-002). */
	switchFrom?: PageView | null
}>(), { switchFrom: null, lookalikes: false, rotatable: false, downloadBusy: false, fullscreen: null, navigationShown: null, compareWith: () => [] })

const emit = defineEmits<{
	switchView: []
	/** *Compare with* the series' other photo at `index` of `compareWith`. */
	compareWith: [index: number]
	/** Opens the group of copies and similar photos. */
	lookalikes: []
	move: []
	download: []
	rotate: [direction: TurnDirection]
	'update:filmstripOpen': [open: boolean]
	'update:flagButtonsShown': [shown: boolean]
	toggleFullscreen: []
	'update:navigationShown': [shown: boolean]
}>()

const edit = useEditEntry()
</script>

<template>
	<NcActions forceMenu :ariaLabel="t('honeycomb', 'More')" v-bind="tip(t('honeycomb', 'More'))">
		<template #icon>
			<AppIcon name="more" />
		</template>
		<NcActionButton v-if="edit !== null && edit.editable.value && edit.inMenu.value" closeAfterClick @click="edit.open()">
			<template #icon>
				<ActionIcon name="settings" />
			</template>
			{{ t('honeycomb', 'Edit') }}
		</NcActionButton>
		<NcActionButton v-if="props.switchFrom !== null" closeAfterClick @click="emit('switchView')">
			<template #icon>
				<AppIcon name="stack" />
			</template>
			{{ switchViewLabel(props.switchFrom) }}
		</NcActionButton>
		<NcActionButton v-if="props.lookalikes" closeAfterClick @click="emit('lookalikes')">
			<template #icon>
				<ActionIcon name="duplicates" />
			</template>
			{{ t('honeycomb', 'Copies and similar…') }}
		</NcActionButton>
		<NcActionButton
			v-for="(name, index) in props.compareWith"
			:key="name"
			closeAfterClick
			@click="emit('compareWith', index)">
			{{ t('honeycomb', 'Compare with {name}', { name }) }}
		</NcActionButton>
		<NcActionButton v-if="props.movable" closeAfterClick @click="emit('move')">
			<template #icon>
				<ActionIcon name="move" />
			</template>
			{{ t('honeycomb', 'Move this photo') }}
		</NcActionButton>
		<NcActionButton
			v-if="props.downloadable"
			:disabled="props.downloadBusy"
			closeAfterClick
			@click="emit('download')">
			<template #icon>
				<ActionIcon name="download" />
			</template>
			{{ props.downloadBusy ? preparingDownloadText() : t('honeycomb', 'Download this photo') }}
		</NcActionButton>
		<template v-if="props.rotatable">
			<NcActionButton closeAfterClick @click="emit('rotate', 'left')">
				<template #icon>
					<ActionIcon name="rotateLeft" />
				</template>
				{{ t('honeycomb', 'Rotate left') }}
			</NcActionButton>
			<NcActionButton closeAfterClick @click="emit('rotate', 'right')">
				<template #icon>
					<ActionIcon name="rotateRight" />
				</template>
				{{ t('honeycomb', 'Rotate right') }}
			</NcActionButton>
		</template>
		<NcActionCheckbox :modelValue="props.filmstripOpen" @update:modelValue="emit('update:filmstripOpen', $event)">
			{{ t('honeycomb', 'Filmstrip') }}
		</NcActionCheckbox>
		<NcActionCheckbox :modelValue="props.flagButtonsShown" @update:modelValue="emit('update:flagButtonsShown', $event)">
			{{ t('honeycomb', 'Show flag buttons') }}
		</NcActionCheckbox>
		<NcActionCheckbox v-if="props.fullscreen !== null" :modelValue="props.fullscreen" @update:modelValue="emit('toggleFullscreen')">
			{{ t('honeycomb', 'Fullscreen') }}
		</NcActionCheckbox>
		<NcActionCheckbox v-if="props.navigationShown !== null" :modelValue="props.navigationShown" @update:modelValue="emit('update:navigationShown', $event)">
			{{ t('honeycomb', 'Nextcloud navigation') }}
		</NcActionCheckbox>
	</NcActions>
</template>
