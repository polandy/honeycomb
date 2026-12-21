// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Component } from 'vue'
import type { CullContext } from '../../src/cull/cull-context.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { computed, defineComponent, h, ref, shallowRef } from 'vue'
import { imageUrl } from '../../src/api/index.ts'
import { provideCullContext } from '../../src/cull/cull-context.ts'
import { useCull } from '../../src/cull/cull-flow.ts'
import { useGridDone } from '../../src/folders/grid-done-flow.ts'
import { useSelectionMode } from '../../src/grid/selection-mode.ts'
import { IMAGE_LOADS_IN_FLIGHT } from '../../src/logic/image-tiers.ts'
import { createLoadQueue } from '../../src/logic/load-queue.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { useLoupeOpening } from '../../src/loupe/loupe-opening.ts'
import { useCullCompare } from '../../src/series/cull-compare.ts'
import { ENTRIES, fakeFlags, fakeStorage, fakeViewState, NO_SERIES, NO_SIDECARS, NO_TAGS, SAVED_SERIES, SET } from './app-cull.ts'

/** One call of a context action: its name and arguments. */
export type ContextCall = [name: string, ...args: unknown[]]

/** What the fake flows of the context report, changed by a test before it mounts. */
export interface ContextCounts {
	rejected: Picture<ListingEntry>[]
	rawRemovable: number
	resumeName: string | null
	resumeOffered?: boolean
	xmpToWrite?: number
}

/** A cull context over a real cull and selection; loupe and compare open for real, the other flows are recording fakes. */
export async function fakeCullContext(entries: readonly ListingEntry[] = ENTRIES) {
	const calls: ContextCall[] = []
	const record = (name: string) => (...args: unknown[]) => {
		calls.push([name, ...args])
	}
	const counts = ref<ContextCounts>({ rejected: [], rawRemovable: 0, resumeName: null })
	const cull = useCull({
		hashImage: () => new Promise(() => undefined),
		saveVisualHashes: async () => undefined,
		measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
		saveQualityValues: async () => undefined,
		wait: async () => {},
		warmPreviews: async () => undefined,
		flags: fakeFlags().api,
		lookupSeries: NO_SERIES,
		saveSeries: SAVED_SERIES,
		tags: NO_TAGS,
	}, fakeStorage(), () => DEFAULT_SETTINGS, NO_SIDECARS)
	cull.open(SET, entries)
	await flushPromises()
	const opening = useLoupeOpening(async (index) => record('reveal')(index), () => true)
	const flow = useCullCompare({ series: () => cull.series.value, decisionOf: cull.decisionOf, decide: record('compareDecide'), pickRest: record('comparePickRest'), removeFromSeries: record('compareRemove'), dissolve: record('compareDissolve'), everySeries: () => cull.everySeries.value, merge: record('compareMerge'), markSeries: record('compareMarkSeries'), settings: () => DEFAULT_SETTINGS, updateSettings: record('updateSettings'), toast: (shown) => record('toast')(shown.message, shown.action), holdHashes: () => undefined, undo: record('undo') })
	const context: CullContext = {
		cull,
		copying: { open: record('copy'), blocked: computed(() => null) },
		rotation: { rotate: async () => undefined },
		staleSidecarOf: () => false,
		originalsProtected: false,
		selection: useSelectionMode(() => cull.view.value, cull.pictures),
		decide: record('decide'),
		decideSaying: record('decideSaying'),
		undoSaying: (say) => {
			calls.push(['undoSaying', say])
			return null
		},
		editSeries: record('editSeries'),
		reduceSeries: record('reduceSeries'),
		clearFlags: () => {
			record('clearFlags')()
			return null
		},
		xmpExport: { count: computed(() => counts.value.xmpToWrite ?? 0), run: async () => record('writeXmp')() },
		deleting: { rejected: computed(() => counts.value.rejected), rawRemovable: computed(() => counts.value.rawRemovable), review: record('review'), removeRaws: record('removeRaws'), removeRawsOf: record('removeRawsOf'), rawRemovableOf: () => 0, summarise: record('summarise'), allDecided: record('allDecided'), markOf: () => null, queueFolders: () => [] },
		moving: { open: record('move'), openShown: record('moveShown'), blockedReason: computed(() => null), inFlight: shallowRef(new Set()), conflict: () => null },
		downloading: { busy: ref(false), download: async () => undefined, downloadShown: () => undefined },
		resume: { resumeName: computed(() => counts.value.resumeName), offered: computed(() => counts.value.resumeOffered ?? false), resume: record('resume'), dismiss: record('dismissResume') },
		seriesCompare: { ...flow, start: record('compareSeries'), startOn: record('compareSeriesOn'), pickRestAndLand: record('pickRestAndLand') },
		unsaved: shallowRef(null),
		saves: { pending: shallowRef(0), notSaved: shallowRef(false) },
		tagEntry: { open: (chosen) => {
			calls.push(['tag', chosen])
			return true
		} },
		headerShown: ref(true),
		home: { fromList: ref(false), back: record('backToFolders'), done: useGridDone({ folderSet: () => null, rows: () => [], progress: () => ({ decided: 0, total: 0 }), cut: () => false, marking: () => new Set(), markDone: async () => undefined, reopen: async () => undefined, tree: () => [], markAllDone: async () => undefined, reopenAll: async () => undefined, cull: record('cull'), step: record('stepNext'), pageView: () => 'cull' }) },
		openLoupe: record('openLoupe'),
		openSettings: record('openSettings'),
		loupe: opening,
		restOffer: (intent, picture) => {
			calls.push(['restOffer', intent, picture])
			return null
		},
		toast: (message, action) => {
			calls.push(['toast', message, action])
			return () => undefined
		},
		toastError: (message, action) => {
			calls.push(['toastError', message, action])
			return () => undefined
		},
		flagApi: fakeFlags().api,
		settings: shallowRef(DEFAULT_SETTINGS),
		updateSettings: record('updateSettings'),
		viewState: fakeViewState(),
		storage: fakeStorage(),
		imageUrl,
		loads: createLoadQueue(() => new Promise<void>(() => undefined), IMAGE_LOADS_IN_FLIGHT),
	}
	return { context, calls, counts, opening, flow }
}

/** Mounts the screen under a parent that provides the context, as App provides it to its screens. */
export function mountInCullContext(screen: Component, context: CullContext, stubs: Record<string, Component | boolean> = {}) {
	const Parent = defineComponent({
		setup() {
			provideCullContext(context)
			return () => h(screen)
		},
	})
	return mount(Parent, { global: { stubs } })
}
