// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagApi, FlagItem, SidecarEtagItem } from '../../src/cull/flags-api.ts'
import type { FolderDoneApi } from '../../src/folders/folder-done.ts'
import type { LibraryApi } from '../../src/folders/folders.ts'
import type { GridPlace } from '../../src/grid/photo-grid-props.ts'
import type { ImmichAlbumDoneApi } from '../../src/immich/immich-album-done.ts'
import type { ImmichAlbumsApi } from '../../src/immich/immich-album-list.ts'
import type { ImmichCullApi } from '../../src/immich/immich-picture-source.ts'
import type { ImmichApi } from '../../src/immich/immich-source.ts'
import type { Decision, StoredDecision } from '../../src/logic/decision.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { SeriesWrite } from '../../src/logic/series-edit.ts'
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { SidecarWrites } from '../../src/logic/sidecar-writes.ts'
import type { StoredViewState, ViewState } from '../../src/logic/view-state.ts'
import type { ListedAccess } from '../../src/logic/writability.ts'
import type { SidecarFlowApi } from '../../src/sidecars/sidecar-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import App from '../../src/app/App.vue'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import { sameDecision, UNDECIDED } from '../../src/logic/decision.ts'
import { FAILED_STATUS, NO_IMMICH } from '../../src/logic/immich-connections.ts'
import { DEFAULT_PAIRING_SETTINGS, memberIds, pairPictures } from '../../src/logic/pairing.ts'
import { NO_ACCESS } from '../../src/logic/writability.ts'
import { SELECTION_FOLDERS_API } from '../../src/selection-folders/register.ts'
import { useViewState } from '../../src/settings/view-state-flow.ts'
import { listingEntry } from './logic/listing-entries.ts'

export const ENTRIES = [
	listingEntry(1, '/Trip/B/IMG_2.JPG'),
	listingEntry(2, '/Trip/A/IMG_10.JPG'),
	listingEntry(3, '/Trip/A/IMG_10.CR3', { mime: 'image/x-dcraw' }),
	listingEntry(4, '/Trip/A/IMG_9.JPG'),
]
export const SET: FolderSet = { paths: ['/Trip'], subfolders: true }

/** A storage over a plain map, or one that throws like a browser with site data blocked. */
export function fakeStorage(stored: Record<string, string> = {}, blocked = false) {
	return () => {
		if (blocked) {
			throw new DOMException('blocked', 'SecurityError')
		}
		return {
			getItem: (key: string) => stored[key] ?? null,
			setItem: (key: string, value: string) => {
				stored[key] = value
			},
			removeItem: (key: string) => {
				delete stored[key]
			},
		}
	}
}

/** The view state over a server that answers `stored` and records each write in `saved`. */
export function fakeViewState(stored: Partial<StoredViewState> = {}, saved: Partial<ViewState>[] = []) {
	return useViewState({
		loadViewState: async () => stored,
		saveViewState: async (patch) => {
			saved.push(patch)
		},
	}, fakeStorage())
}

/** A stored decision of the file with the given flag. */
export function stored(fileId: number, flag: StoredDecision['flag']): StoredDecision {
	return { fileId, rating: 0, colourLabel: null, flag, keepRaw: false }
}

/** A flag API over a table of rows as the server keeps them, which records each save and take-over. */
export function fakeFlags(rows: readonly StoredDecision[] = [], etags: Record<number, string> = {}) {
	const table = new Map<number, FlagItem>(rows.map(({ fileId, flag, keepRaw }) => [fileId, { fileId, flag, keepRaw, sidecarEtag: etags[fileId] ?? null }]))
	const saves: FlagItem[][] = []
	const takenOver: FlagItem[][] = []
	const etagSaves: SidecarEtagItem[][] = []
	const api: { -readonly [K in keyof FlagApi]: FlagApi[K] } = {
		save: async (items) => {
			saves.push([...items])
			items.forEach((item) => table.set(item.fileId, { ...item, sidecarEtag: table.get(item.fileId)?.sidecarEtag ?? null }))
			return { saved: items.map(({ fileId }) => fileId), skipped: [] }
		},
		lookup: async (fileIds) => fileIds.flatMap((fileId) => {
			const row = table.get(fileId)
			return row === undefined ? [] : [{ fileId, flag: row.flag, keepRaw: row.keepRaw, updatedAt: 1 }]
		}),
		takeOver: async (items) => {
			takenOver.push([...items])
			const inserted = items.filter(({ fileId }) => !table.has(fileId))
			inserted.forEach((item) => table.set(item.fileId, item))
			return { saved: inserted.map(({ fileId }) => fileId), skipped: items.filter((item) => !inserted.includes(item)).map(({ fileId }) => ({ fileId, reason: 'exists' })) }
		},
		saveSidecarEtags: async (items) => {
			etagSaves.push([...items])
			const set = items.filter(({ fileId }) => table.has(fileId))
			set.forEach(({ fileId, sidecarEtag }) => table.set(fileId, { ...table.get(fileId)!, sidecarEtag }))
			return { saved: set.map(({ fileId }) => fileId), skipped: items.filter((item) => !set.includes(item)).map(({ fileId }) => ({ fileId, reason: 'missing' })) }
		},
	}
	/** The entries as a listing carries them, with the table's rows. */
	const listed = (entries: readonly ListingEntry[]): ListingEntry[] => entries.map((entry) => {
		const row = table.get(entry.fileId)
		return row === undefined ? entry : { ...entry, flag: row.flag, keepRaw: row.keepRaw, flagUpdated: 1, sidecarEtag: row.sidecarEtag ?? null }
	})
	return { api, saves, takenOver, etagSaves, listed }
}

/** The flag table of each mounted app, which its listings carry. */
const flagTables = new WeakMap<object, ReturnType<typeof fakeFlags>>()

/** A grid that records the moves and reveals it is asked for and has its focus where the test puts it. */
export function gridStub() {
	const calls = { steps: [] as string[], revealed: [] as number[], jumps: [] as string[], focused: 0, place: null as GridPlace, restored: [] as GridPlace[] }
	const component = defineComponent({
		props: ['pictures', 'folderSet', 'groupByFolder', 'tileSize', 'selecting', 'selection', 'decisionOf', 'tagsOf', 'seriesOf', 'offeredSeries', 'openSeries', 'unsaved', 'fileNames', 'imageUrl', 'keepsPlace'],
		setup(_props, { expose, slots }) {
			expose({
				reveal: async (index: number) => {
					calls.revealed.push(index)
				},
				step: async (move: string) => {
					calls.steps.push(move)
				},
				focusedIndex: () => calls.focused,
				jumpSeries: async (direction: string) => {
					calls.jumps.push(direction)
				},
				keepPlace: async (change: () => void) => {
					change()
				},
				place: () => calls.place,
				restorePlace: async (kept: GridPlace) => {
					calls.restored.push(kept)
				},
			})
			return () => h('div', [slots.start?.(), slots.default?.(), slots.end?.()])
		},
	})
	return { component, calls }
}

/** A toolbar stub that renders only its search slot, so the real search field shows. */
export const SEARCH_TOOLBAR = defineComponent({
	setup(_props, { slots }) {
		return () => h('div', slots.search?.())
	},
})

/** The `#skip-actions` target Nextcloud's page holds, where NcContent teleports its skip links. */
export function provideSkipActions() {
	if (document.getElementById('skip-actions') === null) {
		document.body.append(Object.assign(document.createElement('div'), { id: 'skip-actions' }))
	}
}

/** A series lookup with nothing stored. */
export const NO_SERIES = async () => ({ series: [], keptOut: [] })

/** Sidecars with nothing to read, written without a word. */
export const NO_SIDECARS: SidecarWrites = { read: async () => ({ decided: [], tagged: [], rows: new Map() }), write: async () => ({ written: 0, failed: [] }), writeTags: async () => ({ written: 0, failed: [] }) }

/** A series save that keeps each series' id and gives a new one 100. */
export const SAVED_SERIES = async (write: SeriesWrite) => ({ ids: write.series.map(({ id }) => id ?? 100) })

/** A tag list that is empty. */
export const NO_TAGS = { loadTagList: async () => [] }

/** Sidecar endpoints that find no sidecar and save each one, recorded in `saves`. */
export function sidecarApi(saves: SidecarSaveItem[][] = []): SidecarFlowApi {
	return {
		lookupSidecars: async (ids: readonly number[]) => ids.map(() => ({ result: 'notFound' })),
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupEmbeddedXmp: async (ids: readonly number[]) => ids.map(() => ({ result: 'none' })),
		saveSidecars: async (items: readonly SidecarSaveItem[]) => {
			saves.push([...items])
			return items.map((_, index) => ({ result: 'saved', fileId: 100 + index, etag: 'e', size: 1, mtime: 1 }))
		},
		now: () => ({ epochMs: 0, offsetMinutes: 0 }),
	}
}

/** An Immich seam without connections, so no test reaches the network. */
const NO_IMMICH_API: ImmichApi = { listConnections: async () => NO_IMMICH, status: async () => FAILED_STATUS }
/** The wall clock the app's Immich time filter counts from, noon UTC on 20 November 2026. */
const NOW_SECONDS = 1_795_176_000
/** An album API that holds no album. */
export const NO_IMMICH_ALBUMS: ImmichAlbumsApi & ImmichAlbumDoneApi = { albums: async () => ({ albums: [], nextCursor: null }), summary: () => new Promise(() => undefined), done: () => new Promise(() => undefined), reopen: () => new Promise(() => undefined), tally: () => new Promise(() => undefined) }
/** An Immich server that never answers the cull's requests. */
export const SILENT_IMMICH_CULL: ImmichCullApi = { assets: () => new Promise(() => undefined), counts: () => new Promise(() => undefined), saveDecisions: () => new Promise(() => undefined), imageUrl: (id, assetId, size) => `/${id}/${assetId}/${size}` }

/** A library without folders, never scanning. */
export const NO_LIBRARY: LibraryApi & FolderDoneApi = { listLibraryFolders: async () => ({ folders: [], nextCursor: null, withoutPhotos: 0, scanning: null }), checkLibraryRoot: async () => undefined, scanLibrary: async () => ({ done: 0, total: 0 }), markFolderDone: async () => ({ by: '', at: 0, photos: 0 }), reopenFolder: async () => undefined, markFoldersDone: async () => ({ done: [], skipped: [] }), reopenFolders: async () => undefined }

/** Orphaned-sidecar seams with no scan and no server job, so the app shell takes up nothing. */
/** The copy api of a server with no job; a test of Copy… passes its own. */
export const NO_COPY = {
	probe: async () => { throw new Error('No probe in this test') },
	start: async () => { throw new Error('No copy in this test') },
	list: async () => [],
	get: async () => { throw new Error('No job in this test') },
	stop: async () => { throw new Error('No job in this test') },
	undo: async () => { throw new Error('No job in this test') },
}

/** The rejects seam with no delete run on the server, so the app takes none up when it opens. */
export const NO_REJECTS_RUN = {
	list: async () => ({ folders: [], truncated: false }),
	run: { start: async () => null, add: async () => null, status: async () => null, step: async () => null, stop: async () => null, retry: async () => null, permanent: async () => null, dismiss: async () => undefined },
	restore: async () => [],
	saveFlags: async () => ({ skipped: [] }),
}

/** The *Selection folders* seam with no scan and no tag run on the server, so the app takes none up when it opens. */
export const NO_SCAN_RUN = { ...SELECTION_FOLDERS_API, current: async () => null, tags: { ...SELECTION_FOLDERS_API.tags, current: async () => null } }

export const NO_ORPHANED_JOB = {
	scan: async () => ({ sidecars: [], nextCursor: null }),
	startJob: async () => null,
	addJob: async () => null,
	runJob: async () => null,
	jobStatus: async () => null,
	stopJob: async () => null,
	dismissJob: async () => undefined,
	wait: async () => undefined,
}

export function mountApp(props: Record<string, unknown> = {}, decisions: StoredDecision[] = [], stubs: Record<string, unknown> = {}) {
	provideSkipActions()
	const warmed: number[][] = []
	const flags = fakeFlags(decisions)
	const savedSettings: object[] = []
	const savedLists: [string, readonly string[]][] = []
	const sidecarSaves: SidecarSaveItem[][] = []
	const grid = gridStub()
	const wrapper = mount(App, {
		props: {
			storage: fakeStorage(),
			hashImage: () => new Promise(() => undefined),
			saveVisualHashes: async () => undefined,
			measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
			saveQualityValues: async () => undefined,
			warmPreviews: async (ids: readonly number[]) => { warmed.push([...ids]) },
			flags: flags.api,
			lookupSeries: NO_SERIES,
			listFolders: async () => [],
			saveSeries: SAVED_SERIES,
			tags: NO_TAGS,
			saveFile: () => undefined,
			loadSettings: async () => ({}),
			saveSettings: async (settings: object) => { savedSettings.push(settings) },
			saveSettingsList: async (name: string, items: readonly string[]) => { savedLists.push([name, items]) },
			positions: { loadPositions: async () => [], savePosition: async () => undefined },
			location: { read: () => '', write: () => undefined, push: () => undefined, entry: () => 0, back: () => undefined },
			viewState: { loadViewState: async () => ({ info_panel_open: null, gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true }), saveViewState: async () => undefined },
			decidedIn: async () => 0,
			sidecars: sidecarApi(sidecarSaves),
			immich: NO_IMMICH_API,
			orphanedSidecars: NO_ORPHANED_JOB,
			selectionFolders: NO_SCAN_RUN,
			copy: NO_COPY,
			rejects: NO_REJECTS_RUN,
			duplicates: { groups: async () => ({ groups: [], total: 0 }), run: async () => ({ state: 'idle', done: 0, total: 0, phases: [] }), start: async () => ({ state: 'idle', done: 0, total: 0, phases: [] }), stop: async () => ({ state: 'idle', done: 0, total: 0, phases: [] }), dismiss: async () => {} },
			immichCull: SILENT_IMMICH_CULL,
			immichAlbums: NO_IMMICH_ALBUMS,
			immichPositions: { loadPositions: async () => [], savePosition: async () => undefined },
			immichWrite: { candidates: async () => [], check: async () => ({ assets: [], canDelete: true }), write: async () => [], imageUrl: () => '' },
			now: () => NOW_SECONDS,
			library: NO_LIBRARY,
			...props,
		},
		global: { stubs: { AppNavigation: true, FoldersHome: true, FolderPicker: true, PhotoGrid: grid.component, GridToolbar: true, FilterBar: true, PhotoLoupe: true, SettingsDialog: true, ...stubs } },
	})
	flagTables.set(wrapper, flags)
	return { wrapper, warmed, flagSaves: flags.saves, takenOver: flags.takenOver, savedSettings, savedLists, sidecarSaves, grid: grid.calls }
}

/** Each member of a decided picture of the entries as `fileId flag`, by file id. */
export function decidedFlags(wrapper: AppWrapper, entries: readonly ListingEntry[] = ENTRIES): string[] {
	return decidedRows(wrapper, entries).map(({ fileId, flag }) => `${fileId} ${flag}`)
}

/** Each member of a decided picture of the entries with the decision the cull holds, shown or not, by file id. */
export function decidedRows(wrapper: AppWrapper, entries: readonly ListingEntry[] = ENTRIES): StoredDecision[] {
	const decisionOf = wrapper.findComponent(PhotoGrid).props('decisionOf') as (picture: Picture<ListingEntry>) => Decision
	return pairPictures(entries, DEFAULT_PAIRING_SETTINGS)
		.filter((picture) => !sameDecision(decisionOf(picture), UNDECIDED))
		.flatMap((picture) => memberIds(picture).map((fileId) => ({ fileId, ...decisionOf(picture) })))
		.sort((a, b) => a.fileId - b.fileId)
}

/** The base names of the pictures the grid shows, in its order. */
export function shownNames(wrapper: AppWrapper): string[] {
	return wrapper.findComponent(PhotoGrid).props('pictures').map((picture: { baseName: string }) => picture.baseName)
}

/** Confirms the folder set in the folder picker, opened from the toolbar on an open cull or else from the navigation; the entries carry the app's flag rows. */
export async function openCull(wrapper: AppWrapper, set = SET, entries = ENTRIES, access: ListedAccess = NO_ACCESS) {
	// The picker shows once the start has read the settings (IMMICH-001.23).
	await flushPromises()
	if (!wrapper.findComponent(FolderPicker).exists()) {
		const toolbar = wrapper.findComponent(GridToolbar)
		if (toolbar.exists()) {
			toolbar.vm.$emit('changeFolders')
		} else {
			wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		}
		await flushPromises()
	}
	wrapper.findComponent(FolderPicker).vm.$emit('confirm', set, flagTables.get(wrapper)?.listed(entries) ?? entries, access)
	await flushPromises()
}

/** The toolbar's groups flattened into one object, as the tests read them. */
export function toolbarProps(wrapper: AppWrapper) {
	const { folders, view, progress, selection, tasks } = wrapper.findComponent(GridToolbar).props()
	return { folderSet: folders.set, folders: folders.count, ...view, ...progress, ...selection, ...tasks }
}

/** The mounted app. */
export type AppWrapper = ReturnType<typeof mountApp>['wrapper']
