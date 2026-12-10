<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'

import { computed, useTemplateRef } from 'vue'
import CompareTwo from './CompareTwo.vue'
import SeriesCompare from './SeriesCompare.vue'
import SeriesViewer from './SeriesViewer.vue'
import { imageUrl } from '../api/index.ts'
import { lookupEmbeddedXmp, lookupSidecars } from '../api/sidecars.ts'
import { useCullContext } from '../cull/cull-context.ts'
import { analysePreview } from '../series/compare-analysis.ts'
import { loadFaces } from '../series/compare-faces.ts'
import { startPeakingWorker } from '../series/compare-peaking.ts'
import { observeElementSize } from '../shared/observe-size.ts'

const { cull, seriesCompare: flow, tagEntry } = useCullContext()
const viewer = useTemplateRef<InstanceType<typeof SeriesViewer>>('viewer')
/** Where the compare and its viewer mount: inside the loupe when opened from it. */
const container = computed(() => (flow.inLoupe.value ? '.photo-loupe' : 'body'))
const pair = flow.pair
/** The two-photo compare mounts in the loupe when opened from it or from a series compare there. */
const pairContainer = computed(() => (pair.origin.value === 'loupe' ? '.photo-loupe' : container.value))
const devicePixelRatio = () => window.devicePixelRatio
/** The face regions of a picture, from the read-only XMP lookups (ADR 0096). */
const facesOf = (picture: Picture<ListingEntry>) => loadFaces(picture, { sidecars: (ids) => lookupSidecars(ids), embedded: (ids) => lookupEmbeddedXmp(ids) })

/** The keys of the series viewer while it is open, else those of the compare. */
function hotkeys(): HotkeyHandlers {
	return viewer.value?.hotkeys ?? flow.hotkeys
}

defineExpose({ hotkeys })
</script>

<template>
	<SeriesCompare
		v-if="flow.open.value && !flow.viewer.open.value && !pair.open.value"
		:series="flow.current.value"
		:position="flow.position.value"
		:count="flow.count.value"
		:active="flow.active.value"
		:decisionOf="cull.decisionOf"
		:qualityOf="cull.qualityOf"
		:oneSeries="flow.oneSeries.value"
		:container="container"
		:previous="flow.neighbours.value.previous"
		:next="flow.neighbours.value.next"
		@decide="flow.decide"
		@pickRest="flow.pickRest"
		@remove="flow.removeFromSeries"
		@dissolve="flow.dissolve"
		@markDone="flow.markDone"
		@merge="flow.merge"
		@activate="flow.setActive"
		@view="flow.view"
		@columns="flow.setColumns"
		@skip="flow.skip"
		@compareTwo="flow.compareTwo"
		@close="flow.close" />
	<CompareTwo
		v-if="pair.open.value && pair.candidates.value !== null"
		:pictures="pair.candidates.value.pair"
		:origin="pair.origin.value ?? 'selection'"
		:place="pair.origin.value === 'series' ? { position: flow.position.value, count: flow.count.value } : null"
		:decisionOf="cull.decisionOf"
		:winnerOn="pair.winnerOn.value"
		:next="pair.next.value"
		:message="pair.message.value"
		:canUndo="pair.canUndo()"
		:imageUrl="imageUrl"
		:observeSize="observeElementSize"
		:devicePixelRatio="devicePixelRatio"
		:analyse="analysePreview"
		:startPeaking="startPeakingWorker"
		:loadFaces="facesOf"
		:container="pairContainer"
		@decide="pair.decide"
		@swap="pair.swap"
		@nextCandidate="pair.nextCandidate"
		@winner="pair.toggleWinner"
		@undo="pair.undo"
		@close="pair.close" />
	<Teleport :to="container">
		<SeriesViewer
			v-if="flow.viewer.open.value"
			ref="viewer"
			:pictures="flow.viewer.pictures.value"
			:index="flow.viewer.index.value"
			:position="flow.position.value"
			:count="flow.count.value"
			:decisionOf="cull.decisionOf"
			:qualityOf="cull.qualityOf"
			:settings="flow.settings()"
			@update:index="flow.viewer.go"
			@decide="flow.decideInViewer"
			@pickRest="flow.pickRest"
			@toast="flow.toast"
			@updateSettings="flow.updateSettings"
			@tag="tagEntry.open([$event])"
			@close="flow.viewer.close" />
	</Teleport>
</template>
