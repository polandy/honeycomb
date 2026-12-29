<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ListingEntry, SourceEntry } from '../../logic/listing.ts'
import type { Picture } from '../../logic/pairing.ts'
import type { Settings } from '../../logic/settings.ts'
import type { PairViewing } from '../pair-viewer.ts'

import { computed, nextTick, onBeforeUnmount, useTemplateRef } from 'vue'
import CompareTwo from '../../components/CompareTwo.vue'
import PhotoLoupe from '../../components/PhotoLoupe.vue'
import { imageUrl } from '../../api/index.ts'
import { lookupEmbeddedXmp, lookupSidecars } from '../../api/sidecars.ts'
import { useCullContext } from '../../cull/cull-context.ts'
import { VIEW_PRESETS } from '../../logic/browse-preset.ts'
import { UNDECIDED } from '../../logic/decision.ts'
import { NO_SWIPES } from '../../logic/loupe-gesture.ts'
import { DECISIONS_ONLY } from '../../logic/opened-source.ts'
import { pictureFlag, readDecision } from '../../logic/picture-flag.ts'
import { analysePreview } from '../../series/compare-analysis.ts'
import { loadFaces } from '../../series/compare-faces.ts'
import { startPeakingWorker } from '../../series/compare-peaking.ts'
import { fireAndLog } from '../../shared/fire-and-log.ts'
import { useHotkeys } from '../../shared/hotkeys-flow.ts'
import { observeElementSize } from '../../shared/observe-size.ts'
import { VIEWED } from '../pair-viewer.ts'

const props = defineProps<{ viewer: PairViewing }>()

const { settings, updateSettings, viewState, storage } = useCullContext()
const shown = computed(() => props.viewer.shown.value)
const decisionOf = (picture: Picture<SourceEntry>) => readDecision(pictureFlag(picture), UNDECIDED)
const devicePixelRatio = () => window.devicePixelRatio
const facesOf = (picture: Picture<ListingEntry>) => loadFaces(picture, { sidecars: (ids) => lookupSidecars(ids), embedded: (ids) => lookupEmbeddedXmp(ids) })

/** The settings with nothing that decides: no swipe and no flag buttons (SELFOLDERS-003.15). */
const viewing = computed((): Settings => ({ ...settings.value, swipes: NO_SWIPES, flagButtonsShown: false }))
/** Keeps what the loupe changes of the view, never its switched-off flag buttons. */
function keepSettings({ flagButtonsShown: _off, ...patch }: Partial<Settings>) {
	updateSettings(patch)
}

/** The pressed thumbnails, which take the focus back on leaving. */
const pressed = document.activeElement
onBeforeUnmount(() => fireAndLog(nextTick(() => (pressed instanceof HTMLElement && pressed.isConnected ? pressed.focus({ preventScroll: true }) : undefined)), 'return to the pair'))

const viewerLoupe = useTemplateRef<InstanceType<typeof PhotoLoupe>>('viewerLoupe')
/** The loupe's keys without the deciding ones; the compare handles its own. */
useHotkeys(() => {
	if (viewerLoupe.value === null) {
		return null
	}
	const { decide: _decide, 'flag-buttons': _flagButtons, ...keys } = viewerLoupe.value.hotkeys
	return keys
}, () => settings.value.viKeys)
</script>

<template>
	<Teleport to="body">
		<CompareTwo
			v-if="shown?.kind === VIEWED.COMPARE"
			viewOnly
			origin="folders"
			:place="null"
			:pictures="shown.pictures"
			:decisionOf="decisionOf"
			:winnerOn="false"
			:next="null"
			message=""
			:canUndo="false"
			:imageUrl="imageUrl"
			:observeSize="observeElementSize"
			:devicePixelRatio="devicePixelRatio"
			:analyse="analysePreview"
			:startPeaking="startPeakingWorker"
			:loadFaces="facesOf"
			@swap="props.viewer.swap"
			@close="props.viewer.close" />
		<PhotoLoupe
			v-else-if="shown?.kind === VIEWED.LOUPE"
			ref="viewerLoupe"
			viewOnly
			:pictures="[shown.picture]"
			:index="0"
			:capabilities="DECISIONS_ONLY"
			:decisionOf="decisionOf"
			:preset="VIEW_PRESETS.browse"
			:settings="viewing"
			:storage="storage"
			:viewState="viewState"
			@updateSettings="keepSettings"
			@close="props.viewer.close" />
	</Teleport>
</template>
