// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef } from 'vue'
import LoupeScreen from '../../../src/components/LoupeScreen.vue'
import PhotoLoupe from '../../../src/components/PhotoLoupe.vue'
import { buildHierarchy } from '../../../src/logic/folder-hierarchy.ts'
import { DECISIONS_ONLY } from '../../../src/logic/opened-source.ts'
import { DEFAULT_FILTERS } from '../../../src/logic/picture-filter.ts'
import { useSearch } from '../../../src/search/search-flow.ts'
import { SET } from '../app-cull.ts'
import { fakeCullContext, mountInCullContext } from '../cull-context-fake.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const PICK = { kind: 'flag', flag: 'picked' } as const

/** The loupe screen over a fake context, the loupe opened at `index` unless null, the loupe itself stubbed. */
async function mountScreen(index: number | null = 1) {
	const fake = await fakeCullContext()
	const pictures = fake.context.cull.view.value
	if (index !== null) {
		fake.opening.loupe.value = { pictures, index }
	}
	const wrapper = mountInCullContext(LoupeScreen, fake.context, { PhotoLoupe: true })
	return { ...fake, wrapper, pictures, loupe: () => wrapper.findComponent(PhotoLoupe) }
}

/** The loupe screen over the search results at `index`, the results being the fake cull's pictures. */
async function mountOverResults(index: number) {
	const fake = await fakeCullContext()
	const pictures = fake.context.cull.view.value
	const search = useSearch({ tree: () => buildHierarchy([], []), selected: () => null, openFolder: () => undefined, roots: () => [], scanning: () => false, announce: () => undefined, now: () => 0, schedule: () => () => undefined, fetchPage: () => new Promise(() => undefined) })
	const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined, search }
	fake.opening.openResults(index, { found: () => pictures, filtered: () => pictures })
	const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, folderTree }, { PhotoLoupe: true })
	return { ...fake, pictures, loupe: () => wrapper.findComponent(PhotoLoupe) }
}

describe('LoupeScreen', () => {
	// spec: SEARCH-005.4
	it('shows a result\'s decisions with its own writability and without the file actions', async () => {
		const { loupe, context } = await mountOverResults(1)

		expect(loupe().props()).toMatchObject({ capabilities: DECISIONS_ONLY, writabilityOf: context.cull.writabilityOf })
	})

	// spec: SEARCH-005.5
	it('decides the shown result and offers no rest of its series', async () => {
		const { loupe, pictures, calls } = await mountOverResults(1)

		loupe().vm.$emit('decide', PICK, pictures[1])

		expect(calls).toEqual([['decide', PICK, [pictures[1]]]])
	})

	// spec: BROWSE-003.18
	it('gives the end card the three counts of the open folder set in Cull, and none in Browse', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const decisionOf = (picture: Parameters<typeof fake.context.cull.decisionOf>[0]) => ({ ...fake.context.cull.decisionOf(picture), flag: picture === all[0] ? 'rejected' as const : picture === all[1] ? 'picked' as const : 'unflagged' as const })
		const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref({ folder: 'Trip', previous: null, next: 'Zoo' }), step: () => undefined, stepOpen: () => undefined, focus: () => undefined }
		fake.opening.loupe.value = { pictures: all, index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull: { ...fake.context.cull, decisionOf }, folderTree }, { PhotoLoupe: true })

		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ folder: 'Trip', next: 'Zoo', flags: { rejected: 1, picked: 1, unflagged: all.length - 2 } })
		fake.context.cull.pageView.value = 'browse'
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ folder: 'Trip', flags: null })
	})

	// spec: BROWSE-003.21, BROWSE-003.22, BROWSE-003.23
	it('gives the end card the facts of the open folder set and the photos not shown since it opened, in memory only', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const decisionOf = (picture: Parameters<typeof fake.context.cull.decisionOf>[0]) => ({ ...fake.context.cull.decisionOf(picture), flag: picture === all[0] ? 'rejected' as const : 'unflagged' as const })
		const folder = all[0]!.folder
		const deleting = { ...fake.context.deleting, queueFolders: () => [{ folder, done: 1, total: 4 }] }
		const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref({ folder: 'Trip', previous: null, next: 'Zoo' }), step: () => undefined, stepOpen: () => undefined, focus: () => undefined }
		const paths = ref(['/Trip'])
		const folderSet = computed(() => ({ paths: paths.value, subfolders: false }))
		fake.opening.loupe.value = { pictures: all, index: 1 }
		const saves = { pending: shallowRef(0), notSaved: shallowRef(false) }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull: { ...fake.context.cull, decisionOf, folderSet }, deleting, folderTree, saves }, { PhotoLoupe: true })
		const summary = () => wrapper.findComponent(PhotoLoupe).props('folderEnd')!.summary!

		expect(all.length).toBeGreaterThan(2)
		expect(summary().facts.deleting).toEqual({ done: 1, total: 4 })
		expect(summary().facts.bytes.after).toBeLessThan(summary().facts.bytes.now)
		expect(summary().attention).toEqual([{ kind: 'notShown', count: all.length - 1, first: 0 }])

		fake.opening.loupe.value = { pictures: all, index: 0 }
		await flushPromises()
		expect(summary().attention).toEqual(all.length > 2 ? [{ kind: 'notShown', count: all.length - 2, first: 2 }] : [])

		saves.notSaved.value = true
		paths.value = ['/Zoo']
		await flushPromises()
		expect(summary().attention).toEqual([{ kind: 'notSaved' }, { kind: 'notShown', count: all.length - 1, first: 1 }])
	})

	// spec: BROWSE-003.33
	it('gives the end card the series not done once their status is held, and compares the first', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const open = { key: 1, members: [all[0]!, all[1]!] }
		const marked = { key: 3, members: [all[1]!, all[0]!] }
		const settled = shallowRef(false)
		const startOn = vi.fn()
		const cull = { ...fake.context.cull, series: computed(() => [open]), everySeries: computed(() => [open, marked]), seriesSettled: computed(() => settled.value) }
		const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref({ folder: 'Trip', previous: null, next: 'Zoo' }), step: () => undefined, stepOpen: () => undefined, focus: () => undefined }
		fake.opening.loupe.value = { pictures: all, index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull, folderTree, seriesCompare: { ...fake.context.seriesCompare, startOn } }, { PhotoLoupe: true })
		const summary = () => wrapper.findComponent(PhotoLoupe).props('folderEnd')!.summary!

		expect(summary().series).toBeNull()
		expect(summary().attention.map(({ kind }) => kind)).not.toContain('series')

		settled.value = true
		await flushPromises()
		expect(summary().series).toEqual({ total: 2, done: 1 })
		expect(summary().attention).toContainEqual({ kind: 'series', count: 1 })
		summary().openSeries!()
		expect(startOn).toHaveBeenCalledWith(open, all[0], expect.any(Function), 'loupe')
	})

	// spec: BROWSE-003.19
	it('ends a folder set of several folders in Cull with their number, and has no end for one folder outside the tree', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const paths = ref(['/Trip', '/Zoo', '/Lake'])
		const folderSet = computed(() => ({ paths: paths.value, subfolders: false }))
		const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined }
		fake.opening.loupe.value = { pictures: all, index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull: { ...fake.context.cull, folderSet }, folderTree }, { PhotoLoupe: true })

		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toMatchObject({ folder: '', previous: null, next: null, folders: 3, offer: null, flags: { unflagged: all.length } })
		paths.value = ['/Trip']
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toBeNull()
		paths.value = ['/Trip', '/Zoo']
		fake.context.cull.pageView.value = 'browse'
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('folderEnd')).toBeNull()
	})

	// spec: LOUPE-001.40
	it('counts the flags over the open folder set while the loupe pages a filtered view', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const rejected = new Set<unknown>(all.slice(0, 1))
		const decisionOf = (picture: Parameters<typeof fake.context.cull.decisionOf>[0]) => ({ ...fake.context.cull.decisionOf(picture), flag: rejected.has(picture) ? 'rejected' as const : picture === all[1] ? 'picked' as const : 'unflagged' as const })
		fake.opening.loupe.value = { pictures: all.slice(2), index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull: { ...fake.context.cull, decisionOf } }, { PhotoLoupe: true })

		expect(all.length).toBeGreaterThan(2)
		expect(wrapper.findComponent(PhotoLoupe).props('flagCounts')).toEqual({ rejected: 1, picked: 1, total: all.length, allDecided: false })
	})

	// spec: LOUPE-001.40
	it('tells that every photo of the open folder set is flagged, and not before', async () => {
		const fake = await fakeCullContext()
		const all = fake.context.cull.pictures.value
		const flagged = new Set<unknown>(all)
		const decisionOf = (picture: Parameters<typeof fake.context.cull.decisionOf>[0]) => ({ ...fake.context.cull.decisionOf(picture), flag: flagged.has(picture) ? 'picked' as const : 'unflagged' as const })
		fake.opening.loupe.value = { pictures: all, index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, cull: { ...fake.context.cull, decisionOf } }, { PhotoLoupe: true })

		expect(wrapper.findComponent(PhotoLoupe).props('flagCounts')).toEqual({ rejected: 0, picked: all.length, total: all.length, allDecided: true })
	})

	// spec: LOUPE-001.41
	it('gives the context line the open folder, then the active filter, and Library for a set of several folders', async () => {
		const { loupe, context } = await mountScreen()
		const labels = () => loupe().props('context')!.segments.map((segment: { label: string }) => segment.label)

		expect(labels()).toEqual(['Trip'])
		expect(loupe().props('context')!.state).toBeNull()
		context.cull.filters.value = { ...DEFAULT_FILTERS, flags: new Set(['rejected']) }
		await flushPromises()
		expect(labels()).toEqual(['Trip', 'Filter: Rejected'])
	})

	// spec: LOUPE-001.41
	it('starts the context line over the results with the query, then the shown result\'s folder', async () => {
		const { loupe, pictures } = await mountOverResults(1)

		expect(pictures[1]!.folder).toBe('/Trip/A')
		expect(loupe().props('context')).toEqual({ segments: [{ label: 'Results “”', to: { kind: 'grid' } }, { label: 'Trip', to: { kind: 'folder', path: '/Trip' } }, { label: 'A', to: { kind: 'folder', path: '/Trip/A' } }], state: null })
	})

	// spec: LOUPE-001.41
	it('leads a segment back to its level: Folders for the Library, Browse for another folder, the grid for the open one', async () => {
		const fake = await fakeCullContext()
		fake.opening.loupe.value = { pictures: fake.context.cull.view.value, index: 0 }
		const selected: string[] = []
		const folderTree = { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: (path: string) => selected.push(path), end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined }
		const wrapper = mountInCullContext(LoupeScreen, { ...fake.context, folderTree }, { PhotoLoupe: true })
		const open = async (to: object) => {
			fake.opening.loupe.value = { pictures: fake.context.cull.view.value, index: 0 }
			await flushPromises()
			wrapper.findComponent(PhotoLoupe).vm.$emit('openContext', to)
			await flushPromises()
		}

		await open({ kind: 'library' })
		expect(fake.calls).toContainEqual(['backToFolders'])
		await open({ kind: 'folder', path: '/Trip' })
		await open({ kind: 'grid' })
		expect(selected).toEqual([])
		await open({ kind: 'folder', path: '/Elsewhere' })
		expect(selected).toEqual(['/Elsewhere'])
		expect(fake.opening.loupe.value).toBeNull()
	})

	it('shows no loupe while the grid shows', async () => {
		const { loupe } = await mountScreen(null)

		expect(loupe().exists()).toBe(false)
	})

	it('shows the open loupe\'s pictures with the cull and the settings', async () => {
		const { loupe, context, pictures } = await mountScreen()

		expect(loupe().props()).toMatchObject({
			pictures,
			index: 1,
			folderSet: SET,
			decisionOf: context.cull.decisionOf,
			seriesOf: context.cull.seriesOf.value,
			seriesSettled: context.cull.seriesSettled.value,
			tagsOf: context.cull.tags.tagsOf,
			writabilityOf: context.cull.writabilityOf,
			storage: context.storage,
			viewState: context.viewState,
			settings: context.settings.value,
		})
	})

	// spec: LOUPE-001.46
	it('tells the loupe that the series are not settled while a visual hash is still computed', async () => {
		const fake = await fakeCullContext([10, 11].map((time) => listingEntry(time, `/Trip/${time}.JPG`, { captureTime: time })))
		fake.opening.loupe.value = { pictures: fake.context.cull.view.value, index: 0 }
		const wrapper = mountInCullContext(LoupeScreen, fake.context, { PhotoLoupe: true })

		expect(wrapper.findComponent(PhotoLoupe).props('seriesSettled')).toBe(false)
	})

	// spec: XMP-003.55
	it('reads the sidecars of the shown picture first, and of each picture it pages to', async () => {
		const fake = await fakeCullContext()
		const pictures = fake.context.cull.view.value
		const readFirst = vi.spyOn(fake.context.cull, 'readFirst').mockImplementation(() => undefined)
		fake.opening.loupe.value = { pictures, index: 1 }
		const wrapper = mountInCullContext(LoupeScreen, fake.context, { PhotoLoupe: true })

		expect(readFirst.mock.calls).toEqual([[pictures[1]]])
		wrapper.findComponent(PhotoLoupe).vm.$emit('update:index', 2)
		await flushPromises()

		expect(readFirst.mock.calls).toEqual([[pictures[1]], [pictures[2]]])
	})

	it('pages and closes the loupe', async () => {
		const { loupe, opening, calls } = await mountScreen()

		loupe().vm.$emit('update:index', 2)
		await flushPromises()
		expect(loupe().props('index')).toBe(2)
		loupe().vm.$emit('close')
		await flushPromises()

		expect(opening.loupe.value).toBeNull()
		expect(loupe().exists()).toBe(false)
		expect(calls).toEqual([['reveal', 2]])
	})

	it('decides the shown picture and offers the rest of its series', async () => {
		const { loupe, pictures, calls } = await mountScreen()

		loupe().vm.$emit('decide', PICK, pictures[1])
		const [call] = calls.splice(0)
		;(call![3] as () => void)()

		expect(call!.slice(0, 3)).toEqual(['decide', PICK, [pictures[1]]])
		expect(calls).toEqual([['restOffer', PICK, pictures[1]]])
	})

	it('passes the loupe\'s other events to the context', async () => {
		const { loupe, pictures, calls, opening } = await mountScreen()
		const series = { key: 1, members: [pictures[0]!, pictures[1]!] }

		loupe().vm.$emit('toast', { message: 'Saved', action: null })
		loupe().vm.$emit('allDecided')
		loupe().vm.$emit('move')
		loupe().vm.$emit('tag', pictures[1])
		loupe().vm.$emit('updateSettings', { autoAdvance: false })
		loupe().vm.$emit('compareSeries', series, pictures[1])
		loupe().vm.$emit('pickRest', series, pictures[1])
		loupe().vm.$emit('rejectRest', series, pictures[1])

		expect(calls).toEqual([
			['toast', 'Saved', null],
			['allDecided'],
			['moveShown', [], expect.any(Function)],
			['tag', [pictures[1]]],
			['updateSettings', { autoAdvance: false }],
			['compareSeriesOn', series, pictures[1], opening.land, 'loupe'],
			['pickRestAndLand', series, pictures[1], opening.land],
			['decide', { kind: 'flag', flag: 'rejected' }, [pictures[0]]],
		])
	})
})
