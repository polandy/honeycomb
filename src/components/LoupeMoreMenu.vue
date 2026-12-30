<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'
import type { TurnDirection } from '../logic/orientation.ts'

import { computed } from 'vue'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCheckbox from '@nextcloud/vue/components/NcActionCheckbox'
import NcActions from '@nextcloud/vue/components/NcActions'
import EditGlyph from '../edit/EditGlyph.vue'
import ActionIcon from './ActionIcon.vue'
import AppIcon from './AppIcon.vue'
import { switchViewLabel } from '../browse/view-text.ts'
import { preparingDownloadText } from '../download/download-text.ts'
import { vEntry } from '../edit/aria-disabled.ts'
import { copyEntries } from '../edit/copy-entries.ts'
import { COPY_OPENER } from '../edit/copy-focus.ts'
import { useEditEntry } from '../edit/edit-button.ts'
import { useEditContext } from '../edit/edit-context.ts'
import { exportText, exportTip } from '../edit/export-text.ts'
import { infoOverlayText } from '../loupe/info-overlay-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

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
	/** Whether the large flag buttons show; null offers no switch for them. */
	flagButtonsShown: boolean | null
	/** Whether fullscreen is on, or null where the header keeps its own button for it. */
	fullscreen?: boolean | null
	/** Whether Nextcloud's navigation shows, or null where the header keeps its own button for it. */
	navigationShown?: boolean | null
	/** The names of the series' other photos, each offered for the two-photo compare (SERIES-010.13). */
	compareWith?: readonly string[]
	/** Whether the source looks up copies and similar photos (LOUPE-001.44). */
	lookalikes?: boolean
	/** Whether the title row is wide enough for *Copy settings*, *Paste settings* and *Copy to next* here; on a phone Edit's menu has them (EDIT-006.13). */
	copySettings?: boolean
	/** Whether the title row has no room for *Export*, so it is here (EDIT-008.1). */
	exportCopy?: boolean
	/** Whether the title row has no room for the info overlay's button, so it is here (EDIT-009.2). */
	infoOverlay?: boolean
	/** Whether the title row has no room for *Show in folder*, so it is here (LOUPE-001.51). */
	showInFolder?: boolean
	/** The shown view, to offer the other one; null where the page has no views (BROWSE-002). */
	switchFrom?: PageView | null
}>(), { switchFrom: null, copySettings: false, exportCopy: false, infoOverlay: false, showInFolder: false, lookalikes: false, rotatable: false, downloadBusy: false, fullscreen: null, navigationShown: null, compareWith: () => [] })

const emit = defineEmits<{
	switchView: []
	/** *Show in folder* over the search results (SEARCH-003.8). */
	showInFolder: []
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
const overlay = useEditContext()?.infoOverlay
const copying = computed(() => (props.copySettings && edit !== null && edit.editable.value ? copyEntries(edit.copying) : []))
</script>

<template>
	<NcActions forceMenu :ariaLabel="t('honeycomb', 'More')" v-bind="{ ...tip(t('honeycomb', 'More')), [COPY_OPENER]: '' }">
		<template #icon>
			<AppIcon name="more" />
		</template>
		<NcActionButton
			v-if="edit !== null && edit.editable.value && edit.inMenu.value"
			closeAfterClick
			v-bind="tip(t('honeycomb', 'Edit'), keyCap('edit'))"
			@click="edit.open()">
			<template #icon>
				<ActionIcon name="settings" />
			</template>
			{{ t('honeycomb', 'Edit') }}
		</NcActionButton>
		<NcActionButton
			v-for="entry in copying"
			:key="entry.glyph"
			v-entry="{ tip: entry.tip, blocked: entry.blocked }"
			:class="{ 'loupe-more-menu__entry--blocked': entry.blocked }"
			:closeAfterClick="!entry.blocked"
			@click="entry.run()">
			<template #icon>
				<span class="loupe-more-menu__glyph"><EditGlyph :name="entry.glyph" /></span>
			</template>
			{{ entry.label }}
		</NcActionButton>
		<NcActionButton
			v-if="props.exportCopy && edit !== null && edit.editable.value"
			v-entry="{ tip: tip(exportTip(), keyCap('export')), blocked: false }"
			closeAfterClick
			@click="edit.exportCopy()">
			<template #icon>
				<span class="loupe-more-menu__glyph"><EditGlyph name="export" /></span>
			</template>
			{{ exportText() }}
		</NcActionButton>
		<NcActionButton
			v-if="props.infoOverlay && overlay !== undefined"
			v-entry="{ tip: tip(infoOverlayText(), keyCap('info-overlay')), blocked: false }"
			closeAfterClick
			@click="overlay.step()">
			<template #icon>
				<span class="loupe-more-menu__glyph"><EditGlyph name="photoInfo" /></span>
			</template>
			{{ infoOverlayText() }}
		</NcActionButton>
		<NcActionButton
			v-if="props.showInFolder"
			closeAfterClick
			v-bind="tip(t('honeycomb', 'Show in folder'))"
			@click="emit('showInFolder')">
			<template #icon>
				<AppIcon name="folder" />
			</template>
			{{ t('honeycomb', 'Show in folder') }}
		</NcActionButton>
		<NcActionButton
			v-if="props.switchFrom !== null"
			closeAfterClick
			v-bind="tip(switchViewLabel(props.switchFrom), keyCap('toggle-view'))"
			@click="emit('switchView')">
			<template #icon>
				<ActionIcon name="stack" />
			</template>
			{{ switchViewLabel(props.switchFrom) }}
		</NcActionButton>
		<NcActionButton
			v-if="props.lookalikes"
			closeAfterClick
			v-bind="tip(t('honeycomb', 'Copies and similar…'), keyCap('lookalikes'))"
			@click="emit('lookalikes')">
			<template #icon>
				<ActionIcon name="duplicates" />
			</template>
			{{ t('honeycomb', 'Copies and similar…') }}
		</NcActionButton>
		<NcActionButton
			v-for="(name, index) in props.compareWith"
			:key="name"
			closeAfterClick
			v-bind="tip(t('honeycomb', 'Compare with {name}', { name }))"
			@click="emit('compareWith', index)">
			{{ t('honeycomb', 'Compare with {name}', { name }) }}
		</NcActionButton>
		<NcActionButton
			v-if="props.movable"
			closeAfterClick
			v-bind="tip(t('honeycomb', 'Move this photo'), keyCap('move'))"
			@click="emit('move')">
			<template #icon>
				<ActionIcon name="move" />
			</template>
			{{ t('honeycomb', 'Move this photo') }}
		</NcActionButton>
		<NcActionButton
			v-if="props.downloadable"
			v-entry="{ tip: blockedTip(t('honeycomb', 'Download this photo'), props.downloadBusy ? preparingDownloadText() : null, keyCap('download')) }"
			closeAfterClick
			@click="emit('download')">
			<template #icon>
				<ActionIcon name="download" />
			</template>
			{{ props.downloadBusy ? preparingDownloadText() : t('honeycomb', 'Download this photo') }}
		</NcActionButton>
		<template v-if="props.rotatable">
			<NcActionButton closeAfterClick v-bind="tip(t('honeycomb', 'Rotate left'), keyCap('rotate-left'))" @click="emit('rotate', 'left')">
				<template #icon>
					<ActionIcon name="rotateLeft" />
				</template>
				{{ t('honeycomb', 'Rotate left') }}
			</NcActionButton>
			<NcActionButton closeAfterClick v-bind="tip(t('honeycomb', 'Rotate right'), keyCap('rotate-right'))" @click="emit('rotate', 'right')">
				<template #icon>
					<ActionIcon name="rotateRight" />
				</template>
				{{ t('honeycomb', 'Rotate right') }}
			</NcActionButton>
		</template>
		<NcActionCheckbox :modelValue="props.filmstripOpen" v-bind="tip(t('honeycomb', 'Filmstrip'))" @update:modelValue="emit('update:filmstripOpen', $event)">
			{{ t('honeycomb', 'Filmstrip') }}
		</NcActionCheckbox>
		<NcActionCheckbox
			v-if="props.flagButtonsShown !== null"
			:modelValue="props.flagButtonsShown"
			v-bind="tip(t('honeycomb', 'Show flag buttons'), keyCap('flag-buttons'))"
			@update:modelValue="emit('update:flagButtonsShown', $event)">
			{{ t('honeycomb', 'Show flag buttons') }}
		</NcActionCheckbox>
		<NcActionCheckbox
			v-if="props.fullscreen !== null"
			:modelValue="props.fullscreen"
			v-bind="tip(t('honeycomb', 'Fullscreen'), keyCap('fullscreen'))"
			@update:modelValue="emit('toggleFullscreen')">
			{{ t('honeycomb', 'Fullscreen') }}
		</NcActionCheckbox>
		<NcActionCheckbox
			v-if="props.navigationShown !== null"
			:modelValue="props.navigationShown"
			v-bind="tip(t('honeycomb', 'Nextcloud navigation'))"
			@update:modelValue="emit('update:navigationShown', $event)">
			{{ t('honeycomb', 'Nextcloud navigation') }}
		</NcActionCheckbox>
	</NcActions>
</template>

<style scoped>
.loupe-more-menu__glyph {
	display: flex;
	align-items: center;
	justify-content: center;
	width: var(--default-clickable-area);
	height: var(--default-clickable-area);
}

.loupe-more-menu__entry--blocked :deep(button) {
	opacity: .5;
}
</style>
