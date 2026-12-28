// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../src/logic/decision.ts'
import type { XmpCacheRow } from '../../src/logic/xmp-cache.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { XMP_READER } from '../../src/logic/xmp-cache.ts'
import { useLibraryRejects } from '../../src/trash/library-rejects-flow.ts'
import { ENTRIES, SET, stored } from './app-cull.ts'
import { access, cullWith } from './cull-sidecars-fake.ts'
import { listingEntry } from './logic/listing-entries.ts'

const PICKED: Decision = { ...UNDECIDED, flag: 'picked' }
const REJECTED: Decision = { ...UNDECIDED, flag: 'rejected' }

/** The listing with IMG_2's sidecar under the ETag. */
const withSidecar = (etag: string) => [...ENTRIES, listingEntry(5, '/Trip/B/IMG_2.JPG.xmp', { etag })]

/** The cache row of IMG_2's sidecar stating the flag. */
function sidecarRow(etag: string, flag: Decision['flag'], state: XmpCacheRow['state'] = 'read'): XmpCacheRow {
	return { fileId: 5, kind: 'sidecar', etag, reader: XMP_READER, state, reason: null, rating: null, flag, colourLabel: null, keepRaw: null, orientation: null, edit: null, tags: null }
}

/** The cache row of the sidecar of IMG_10's RAW, listed as file 6. */
const pairRow = (etag: string, values: Partial<XmpCacheRow>): XmpCacheRow => ({ ...sidecarRow(etag, 'unflagged'), fileId: 6, flag: null, ...values })
const withPairSidecar = (etag: string) => [...ENTRIES, listingEntry(6, '/Trip/A/IMG_10.CR3.xmp', { etag })]
const keptRow = (fileId: number, flag: Decision['flag']) => ({ ...stored(fileId, flag), keepRaw: true })

describe('useCull: writing flags through to the sidecars', () => {
	// spec: XMP-003.43
	it('writes a flag and a Keep RAW step through with their flag fields', async () => {
		const { cull, writes, flags, picture } = cullWith({ writeFlags: true })
		cull.open(SET, ENTRIES)
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])
		cull.decide({ kind: 'keepRaw' }, [picture('IMG_10')])
		await flushPromises()

		expect(flags.saves.map((items) => items.map(({ fileId }) => fileId))).toEqual([[2, 3], [2, 3]])
		expect(writes.map((write) => write.map(({ name, decision, fields }) => [name, decision.flag, decision.keepRaw, fields]))).toEqual([
			[['IMG_10', 'picked', false, ['flag']]],
			[['IMG_10', 'picked', true, ['keepRaw']]],
		])
	})

	// spec: XMP-003.44
	it('keeps a flag whose sidecar write failed and takes a failed rating back', async () => {
		const { cull, writes, flags, picture, notSaved } = cullWith({ writeFlags: true, failing: { IMG_10: 'notPermitted' } })
		cull.open(SET, ENTRIES)
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture('IMG_10')])
		cull.decide({ kind: 'rating', rating: 2 }, [picture('IMG_10')])
		await flushPromises()

		expect(writes).toHaveLength(2)
		expect(cull.decisionOf(picture('IMG_10'))).toMatchObject({ flag: 'rejected', rating: 0 })
		expect(flags.saves).toMatchObject([[2, 3].map((fileId) => ({ fileId, flag: 'rejected' }))])
		expect(notSaved).toEqual([])
	})

	// spec: XMP-003.45
	it('records the ETag of each saved sidecar for its member, also with the setting off', async () => {
		const { cull, flags, picture } = cullWith({ stored: [stored(2, 'picked'), stored(3, 'picked')] })
		cull.open(SET, ENTRIES)
		await flushPromises()

		cull.sidecarsSaved([{ picture: picture('IMG_10'), path: '/Trip/A/IMG_10.CR3.xmp', created: true, fileId: 50, etag: 'n1' }])
		await flushPromises()

		expect(flags.etagSaves).toEqual([[{ fileId: 3, sidecarEtag: 'n1' }]])
	})
})

describe('useCull: syncing the flags with the sidecars on a visit', () => {
	// spec: DECISIONS-001.41
	it('takes a picture over with the ETag of the sidecar it read', async () => {
		const { flags, open } = cullWith({ takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('s1', 'picked')] })

		open(SET, withSidecar('s1'))
		await flushPromises()

		expect(flags.takenOver.flat().find(({ fileId }) => fileId === 1)).toEqual({ fileId: 1, flag: 'picked', keepRaw: false, sidecarEtag: 's1' })
	})

	// spec: XMP-003.46
	it('records the ETag of a sidecar that states the row and writes nothing', async () => {
		const { writes, flags, open } = cullWith({ writeFlags: true, stored: [stored(1, 'picked')], takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('s1', 'picked')] })

		open(SET, withSidecar('s1'))
		await flushPromises()

		expect(flags.etagSaves).toEqual([[{ fileId: 1, sidecarEtag: 's1' }]])
		expect(writes).toEqual([])
	})

	// spec: XMP-003.47
	it('takes over a flag changed in digiKam without an undo step or counts and records its ETag', async () => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: true, stored: [stored(1, 'rejected')], etags: { 1: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('e2', 'picked')] })

		open(SET, withSidecar('e2'))
		await flushPromises()
		cull.undo()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		expect(flags.saves).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }]])
		expect(flags.etagSaves).toEqual([[{ fileId: 1, sidecarEtag: 'e2' }]])
		expect(writes).toEqual([])
	})

	// spec: XMP-003.48
	it.each([['unchanged', 's1'], ['never known', undefined]])('writes the row\'s flag to a sidecar whose ETag is %s', async (_case, etag) => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: true, stored: [stored(1, 'picked')], etags: etag === undefined ? {} : { 1: etag }, takenOver: Promise.resolve(new Map([['IMG_2', REJECTED]])), rows: [sidecarRow('s1', 'rejected')] })

		open(SET, withSidecar('s1'))
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		expect(flags.saves).toEqual([])
		expect(writes.map((write) => write.map(({ name, decision, fields }) => [name, decision.flag, fields]))).toEqual([[['IMG_2', 'picked', ['flag', 'keepRaw']]]])
	})

	// spec: XMP-003.64
	it('takes over the pick of a sidecar that appeared after an unflagged photo had none', async () => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: true, stored: [stored(1, 'unflagged')], takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('s1', 'picked')] })

		open(SET, withSidecar('s1'))
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		expect(flags.saves).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }]])
		expect(flags.etagSaves).toEqual([[{ fileId: 1, sidecarEtag: 's1' }]])
		expect(writes).toEqual([])
	})

	// spec: XMP-008.21
	it('writes the held sidecar of a picked picture that has none on the next visit', async () => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: true, stored: [stored(1, 'picked')] })

		open(SET, ENTRIES)
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		expect(flags.saves).toEqual([])
		expect(writes.map((write) => write.map(({ name, decision, fields }) => [name, decision.flag, fields]))).toEqual([[['IMG_2', 'picked', ['flag', 'keepRaw']]]])
	})

	// spec: XMP-003.35, XMP-003.49
	it('takes over a flag changed in digiKam with the setting off, and writes no sidecar', async () => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: false, stored: [stored(1, 'rejected')], etags: { 1: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('e2', 'picked')] })

		open(SET, withSidecar('e2'))
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		expect(flags.saves).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }]])
		expect(writes).toEqual([])
	})

	// spec: XMP-003.49
	it.each([
		['read-only', { listed: access({ '/Trip/B': 1 }) }],
		['refused', { state: 'refused' as const }],
	])('neither takes over nor writes a %s picture', async (_case, { listed, state }: { listed?: ReturnType<typeof access>, state?: 'refused' }) => {
		const { cull, writes, flags, open, picture } = cullWith({ writeFlags: true, stored: [stored(1, 'rejected')], etags: { 1: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_2', PICKED]])), rows: [sidecarRow('e2', 'picked', state)] })

		open(SET, withSidecar('e2'), listed)
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('rejected')
		expect(flags.saves).toEqual([])
		expect(writes).toEqual([])
	})

	// spec: DECISIONS-001.47, DELETE-005.8
	it('shows a photo rescued in the reject review unflagged, though its sidecar still states rejected', async () => {
		const { cull, flags, open, picture } = cullWith({ stored: [keptRow(2, 'rejected'), keptRow(3, 'rejected')], etags: { 3: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_10', { ...REJECTED, keepRaw: true }]])), rows: [pairRow('e1', { flag: 'rejected', keepRaw: true })] })
		const review = useLibraryRejects({ list: async () => ({ folders: [], truncated: false }), saveFlags: flags.api.save }, { toastError: () => {}, startDelete: () => {} })

		await review.toggleRescue({ members: [2, 3].map((fileId) => ({ fileId, name: `IMG_10.${fileId}`, size: 1, etag: 'm' })), sidecars: [], keepRaw: true })
		open(SET, withPairSidecar('e1'))
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_10'))).toMatchObject({ flag: 'unflagged', keepRaw: true })
		expect(flags.takenOver.flat().filter(({ fileId }) => fileId === 2 || fileId === 3)).toEqual([])
		expect(flags.saves).toHaveLength(1)
	})

	// spec: XMP-003.63
	it('keeps a pick and Keep RAW stored with the setting off when another program changes only the rating', async () => {
		const { cull, flags, open, picture } = cullWith({ stored: [keptRow(2, 'picked'), keptRow(3, 'picked')], etags: { 3: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_10', { ...UNDECIDED, rating: 4 }]])), rows: [pairRow('e2', { rating: 4 })] })

		open(SET, withPairSidecar('e2'))
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_10'))).toMatchObject({ rating: 4, flag: 'picked', keepRaw: true })
		expect(flags.saves).toEqual([])
	})
})

describe('useCull: a take-over the server did not save', () => {
	/** A cull whose row of IMG_10 says rejected and Keep RAW under `e1`, while its sidecar was picked elsewhere (`e2`). */
	const changedElsewhere = () => cullWith({ writeFlags: true, stored: [keptRow(2, 'rejected'), keptRow(3, 'rejected')], etags: { 3: 'e1' }, takenOver: Promise.resolve(new Map([['IMG_10', PICKED]])), rows: [pairRow('e2', { flag: 'picked' })] })

	// spec: XMP-003.62
	it('records no ETag and writes no sidecar, and the next visit takes the flag over again', async () => {
		const { writes, flags, open } = changedElsewhere()
		const { save } = flags.api
		flags.api.save = async () => Promise.reject(new Error('locked'))

		open(SET, withPairSidecar('e2'))
		await flushPromises()
		expect(flags.etagSaves).toEqual([])
		expect(writes).toEqual([])

		flags.api.save = save
		open(SET, withPairSidecar('e2'))
		await flushPromises()
		expect(flags.saves).toEqual([[3, 2].map((fileId) => ({ fileId, flag: 'picked', keepRaw: true }))])
		expect(flags.etagSaves).toEqual([[{ fileId: 3, sidecarEtag: 'e2' }]])
	})

	// spec: XMP-003.62
	it('records no ETag for a later sidecar save either, until a flag of the photo is saved', async () => {
		const { cull, flags, open, picture } = changedElsewhere()
		const { save } = flags.api
		flags.api.save = async () => Promise.reject(new Error('locked'))
		open(SET, withPairSidecar('e2'))
		await flushPromises()
		const rated = [{ picture: picture('IMG_10'), path: '/Trip/A/IMG_10.CR3.xmp', created: false, fileId: 6, etag: 'e3' }]

		cull.sidecarsSaved(rated)
		await flushPromises()
		expect(flags.etagSaves).toEqual([])

		flags.api.save = save
		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture('IMG_10')])
		cull.sidecarsSaved(rated)
		await flushPromises()
		expect(flags.etagSaves).toEqual([[{ fileId: 3, sidecarEtag: 'e3' }]])
	})

	// spec: XMP-003.62
	it('writes no sidecar of a cull left while the take-over was saving', async () => {
		const { writes, flags, open } = changedElsewhere()
		const { save } = flags.api
		let answer = () => {}
		const answered = new Promise<void>((resolve) => {
			answer = resolve
		})
		flags.api.save = async (items, options) => answered.then(() => save(items, options))
		open(SET, withPairSidecar('e2'))
		await flushPromises()
		expect(writes).toEqual([])

		open(SET, [])
		answer()
		await flushPromises()

		expect(flags.saves).toHaveLength(1)
		expect(writes).toEqual([])
	})
})
