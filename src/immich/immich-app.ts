// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { StoredImmichFilters } from '../logic/immich-filter-storage.ts'
import type { WrittenState } from '../logic/immich-write-plan.ts'
import type { ViewStateApi } from '../settings/view-state-flow.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { ImmichCopyContext } from './immich-copy.ts'
import type { ImmichCullContext } from './immich-cull.ts'
import type { ImmichFoldersApi } from './immich-folders.ts'
import type { ImmichCullApi } from './immich-picture-source.ts'
import type { ImmichPositionApi } from './immich-resume.ts'
import type { ImmichApi } from './immich-source.ts'
import type { ImmichWriteApi } from './immich-write.ts'

import { computed, ref, watch } from 'vue'
import { filtersKey, filtersPatch, storedFiltersOf } from '../logic/immich-filter-storage.ts'
import { browserCalendar } from '../logic/immich-filters.ts'
import { immichOnlyOffer } from '../logic/immich-only.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { formatCaptureDay } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { useImmichAlbums } from './immich-album-list.ts'
import { useImmichCopy } from './immich-copy.ts'
import { useImmichCull } from './immich-cull.ts'
import { useImmichResume } from './immich-resume.ts'
import { useImmichRoots } from './immich-roots.ts'
import { useImmichSource } from './immich-source.ts'
import { useTrashUndo } from './immich-trash-undo.ts'
import { useImmichWrite } from './immich-write.ts'

/** The seams the app's Immich side is built from. */
export interface ImmichAppContext {
	readonly source: ImmichApi
	readonly cull: ImmichCullApi
	readonly albums: ImmichFoldersApi
	readonly positions: ImmichPositionApi
	readonly write: ImmichWriteApi
	readonly storage: BrowserStorage
	/** Where each connection's filters are kept (ADR 0019). */
	readonly viewState: ViewStateApi
	readonly now: () => number
	readonly toast: ImmichCullContext['toast']
	/** Whether an admin protects the originals, so a write sends no reject to Immich's trash (IMMICH-004.43). */
	readonly originalsProtected?: boolean
	/** The move to Nextcloud; without it the selection offers none (IMMICH-008). */
	readonly copy?: ImmichCopyContext | undefined
}

/** The app's Immich side: the source switcher, the opened connection's status and its cull (IMMICH-001, IMMICH-002). */
export function useImmichApp(context: ImmichAppContext) {
	const immich = useImmichSource(context.source, context.storage)
	const shown = computed(() => immich.source.value === 'immich')
	const opened = immich.connection
	const openedStatus = computed(() => opened.value && immich.statusOf(opened.value.id))
	const onlyOffer = computed(() => immichOnlyOffer(immich.availability.value, openedStatus.value))
	// The view state is read once per visit, so the filters written since overlay its answer.
	const written = new Map<string, StoredImmichFilters>()
	let opening = 0
	// The opened album of the opened connection, null for its library (IMMICH-005.21).
	const album = ref<string | null>(null)
	const albums = useImmichAlbums(context.albums)
	watch(() => (shown.value ? opened.value?.id ?? null : null), (id) => (id === null ? albums.close() : albums.show(id)), { immediate: true })
	const cull = useImmichCull({ api: context.cull, now: context.now, calendar: browserCalendar, dayLabel: formatCaptureDay, toast: context.toast, saveFilters })
	const resume = useImmichResume({ api: context.positions, cull, toast: (message, action) => context.toast.show(message, action), connections: () => immich.connections.value, totalOf: (id) => immich.statusOf(id)?.total ?? null, now: context.now })
	// The pictures show once the shown connection answers ok, and start over whenever it opens again.
	watch(() => (shown.value && openedStatus.value?.state === 'ok' ? opened.value!.id : null), (id) => {
		opening += 1
		if (id !== null) {
			fireAndLog(openOnStoredFilters(id, opening, album.value), 'Could not open the Immich connection')
		}
	})

	/** Opens the cull on the stored filters of the connection or its album, unless another open came since (IMMICH-002.32, IMMICH-005.24). */
	async function openOnStoredFilters(id: string, asked: number, albumId: string | null) {
		const stored = await storedFilters(id, albumId)
		if (asked === opening) {
			cull.open(id, written.get(filtersKey(id, albumId)) ?? stored, albumId)
			if (albumId === null) {
				resume.offer(id)
			}
		}
	}

	/** Opens an album of the opened connection as a cull, null its library (IMMICH-005.21). */
	function openAlbum(albumId: string | null) {
		album.value = albumId
		opening += 1
		if (shown.value && openedStatus.value?.state === 'ok') {
			fireAndLog(openOnStoredFilters(opened.value!.id, opening, albumId), 'Could not open the Immich album')
		}
	}

	/** The filters of the connection or its album in the view state; `null`, so the defaults apply, when it cannot be read. */
	async function storedFilters(id: string, albumId: string | null): Promise<unknown> {
		try {
			return storedFiltersOf(await context.viewState.loadViewState(), id, albumId)
		} catch (error) {
			logger.error('Could not read the stored Immich filters; the defaults apply.', { error })
			return null
		}
	}

	/** Keeps the filters of the connection or its album for its next open. */
	function saveFilters(id: string, stored: StoredImmichFilters, albumId: string | null) {
		written.set(filtersKey(id, albumId), stored)
		fireAndLog(context.viewState.saveViewState(filtersPatch(id, albumId, stored)), 'Could not keep the Immich filters')
	}

	/** Opens the connection's library and asks its status again. */
	function openConnection(connectionId: string) {
		if (album.value !== null && opened.value?.id === connectionId) {
			openAlbum(null)
		}
		album.value = null
		immich.open(connectionId)
		fireAndLog(immich.check(connectionId), 'Could not check the Immich connection')
	}

	/** Asks the opened connection's status again (IMMICH-001.19). */
	function checkOpened() {
		if (opened.value !== null) {
			fireAndLog(immich.check(opened.value.id), 'Could not check the Immich connection')
		}
	}
	// The folder picker offers *I only use Immich* by the status of the connection to open (IMMICH-001.21).
	fireAndLog(immich.load().then(async () => {
		if (!await immich.restore()) {
			checkOpened()
		}
		resume.refresh()
	}), 'Could not load the Immich connections')

	const undo = useTrashUndo({ write: context.write.write, toast: context.toast, restored: showRestored })
	// A photo moved to the Immich trash leaves the grid, and the undo's restore lists it again (IMMICH-004.35).
	const trashed = (id: string, states: ReadonlyMap<string, WrittenState>) => {
		undo.offer(id, states)
		cull.removeAssets(new Set(states.keys()))
	}
	const write = useImmichWrite(context.write, () => opened.value, () => cull.decidedAssets.value, cull.adopt, cull.wrote, trashed, () => context.originalsProtected === true)
	watch(() => (shown.value ? opened.value?.id : undefined), (id) => id !== undefined && fireAndLog(write.refreshPending(), 'Could not count the pending Immich changes'), { immediate: true })

	/** Shows the assets the undo of a trash restored, only while their connection is open (IMMICH-004.33). */
	function showRestored(id: string, states: ReadonlyMap<string, WrittenState>) {
		if (opened.value?.id === id) {
			cull.restored(states)
			cull.setFilters(cull.filters.value)
			write.restored(states)
		}
	}

	const roots = useImmichRoots({ api: context.albums, toast: context.toast.show, toastError: context.toast.showError, connections: () => immich.connections.value, statusOf: immich.statusOf, open: (connectionId, albumId) => {
		immich.choose('immich')
		openConnection(connectionId)
		if (albumId !== null) {
			openAlbum(albumId)
		}
	} })

	/** The open album's name, for the loupe's context line; null for the library or while the list has not named it (LOUPE-001.41). */
	const albumName = computed(() => (album.value === null ? null : albums.list.value.albums.find((each) => each.albumId === album.value)?.name ?? null))

	const copy = context.copy === undefined ? undefined : useImmichCopy({ ...context.copy, originalsProtected: context.originalsProtected === true })

	return { copy, roots, immich, shown, opened, openedStatus, onlyOffer, cull, resume, write, albums, album, albumName, openAlbum, openConnection, checkOpened }
}
