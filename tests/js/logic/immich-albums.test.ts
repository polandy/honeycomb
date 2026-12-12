// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AlbumSummary, ImmichAlbum } from '../../../src/logic/immich-albums.ts'

import { describe, expect, it } from 'vitest'
import { albumRow, albumsArrived, albumsAsked, albumsFailed, EMPTY_ALBUMS, wantsAlbums } from '../../../src/logic/immich-albums.ts'

const album = (n: number, name = `Album ${n}`): ImmichAlbum => ({ albumId: `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`, name, shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null })
const summary = (assetCount: number, undecided: number, newestAt: number | null = 1_794_996_400): AlbumSummary => ({ assetCount, picked: assetCount - undecided, rejected: 0, undecided, newestAt })

describe('the album list', () => {
	// spec: IMMICH-005.5
	it('wants its first page, then the next while a cursor is left and none is asked', () => {
		expect(wantsAlbums(EMPTY_ALBUMS)).toBe(true)
		const asked = albumsAsked(EMPTY_ALBUMS)
		expect(asked.state).toBe('loading')
		expect(wantsAlbums(asked)).toBe(false)

		const first = albumsArrived(asked, { albums: [album(1), album(2)], nextCursor: 'c1' })
		expect(first).toEqual({ albums: [album(1), album(2)], nextCursor: 'c1', started: true, state: 'idle', failure: null })
		expect(wantsAlbums(first)).toBe(true)

		const last = albumsArrived(albumsAsked(first), { albums: [album(3)], nextCursor: null })
		expect(last.albums.map((each) => each.name)).toEqual(['Album 1', 'Album 2', 'Album 3'])
		expect(wantsAlbums(last)).toBe(false)
	})

	// spec: IMMICH-005.2
	it('ends without albums when the connection has none', () => {
		const none = albumsArrived(albumsAsked(EMPTY_ALBUMS), { albums: [], nextCursor: null })

		expect(none).toMatchObject({ albums: [], started: true, state: 'idle' })
		expect(wantsAlbums(none)).toBe(false)
	})

	// spec: IMMICH-005.20
	it('lists an album only once when a later page repeats it', () => {
		const first = albumsArrived(EMPTY_ALBUMS, { albums: [album(1), album(2)], nextCursor: 'c1' })

		expect(albumsArrived(first, { albums: [album(2, 'Renamed'), album(3)], nextCursor: null }).albums).toEqual([album(1), album(2), album(3)])
	})

	// spec: IMMICH-005.38
	it('keeps the albums listed when a page fails, wants nothing until a retry, and forgets the failure on the next ask', () => {
		const first = albumsArrived(EMPTY_ALBUMS, { albums: [album(1)], nextCursor: 'c1' })
		const failed = albumsFailed(albumsAsked(first), 'unreachable')

		expect(failed).toMatchObject({ albums: [album(1)], nextCursor: 'c1', state: 'failed', failure: 'unreachable' })
		expect(wantsAlbums(failed)).toBe(false)
		expect(albumsAsked(failed)).toMatchObject({ state: 'loading', failure: null })
	})
})

describe('albumRow of a done album', () => {
	const done = { at: 1_795_000_000, assets: 40 }

	// spec: IMMICH-005.15
	it('counts the photos Immich added since Mark done', () => {
		expect(albumRow({ ...summary(43, 0), done })).toMatchObject({ kind: 'counted', done, added: 3 })
	})

	// spec: IMMICH-005.15
	it('never counts a negative new number when Immich removed photos', () => {
		expect(albumRow({ ...summary(38, 0), done })).toMatchObject({ done, added: 0 })
		expect(albumRow({ ...summary(40, 0), done })).toMatchObject({ added: 0 })
	})

	// spec: IMMICH-005.15
	it('keeps an empty album that was marked done as empty', () => {
		expect(albumRow({ ...summary(0, 0, null), done })).toEqual({ kind: 'empty' })
	})
})

describe('albumRow of a done album with undecided assets', () => {
	const done = { at: 1_795_000_000, assets: 40 }

	// spec: IMMICH-005.49
	it('counts the undecided assets as decided but the new ones, and the album as complete without new ones', () => {
		expect(albumRow({ ...summary(40, 25), done })).toMatchObject({ undecided: 0, complete: true })
		expect(albumRow({ ...summary(43, 25), done })).toMatchObject({ undecided: 3, complete: false, added: 3 })
		expect(albumRow({ ...summary(43, 2), done })).toMatchObject({ undecided: 2, added: 3 })
		expect(albumRow(summary(40, 25))).toMatchObject({ undecided: 25, complete: false })
	})
})

describe('albumRow', () => {
	// spec: IMMICH-005.8
	it('is counting until its summary came, and failed when it could not be counted', () => {
		expect(albumRow(undefined)).toEqual({ kind: 'counting' })
		expect(albumRow('failed')).toEqual({ kind: 'failed' })
	})

	// spec: IMMICH-005.10
	it('is empty for an album without assets', () => {
		expect(albumRow(summary(0, 0, null))).toEqual({ kind: 'empty' })
	})

	// spec: IMMICH-005.8, IMMICH-005.11
	it('carries the count, the undecided ones and the newest date, complete once nothing is undecided', () => {
		expect(albumRow(summary(214, 37))).toEqual({ kind: 'counted', count: 214, undecided: 37, newestAt: 1_794_996_400, complete: false, done: null, added: 0 })
		expect(albumRow(summary(1, 0))).toEqual({ kind: 'counted', count: 1, undecided: 0, newestAt: 1_794_996_400, complete: true, done: null, added: 0 })
	})

	// spec: IMMICH-005.10
	it('treats a count without a newest date as empty', () => {
		expect(albumRow(summary(3, 3, null))).toEqual({ kind: 'empty' })
	})
})
