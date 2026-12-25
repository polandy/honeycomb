// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { PasteContext } from '../../../src/edit/take-back.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../../../src/logic/sidecar-sync.ts'
import type { EditChange } from '../../../src/logic/undo.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { usePictureEdits } from '../../../src/edit/picture-edits.ts'
import { takeBack } from '../../../src/edit/take-back.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { logger } from '../../../src/shared/logger.ts'
import { useSidecarSync } from '../../../src/sidecars/sidecar-sync-run.ts'
import { CANONICAL_TIME, packetOf, textOf } from '../logic/xmp/xmp-builders.ts'
import { exposed, pairOf, photo, SIZE, writeOf } from './edit-fakes.ts'

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

const LONE = photo(1)
const PAIR = pairOf(1)
const JPG = 101
const CR3 = 102

/** A sidecar with the exposure, and whatever else another device wrote. */
const bytesOf = (exposure: string, more: Record<string, string> = {}) => serializeXmp(packetOf({ 'crs:HasSettings': 'True', 'crs:Exposure2012': exposure, ...more }), CANONICAL_TIME)

/** A server holding sidecars by file id; a save under an outdated ETag answers `changed`. */
function server(ids: readonly number[]) {
	let version = 0
	const held = new Map<number, { bytes: Uint8Array, etag: string }>()
	const put = (fileId: number, bytes: Uint8Array) => void held.set(fileId, { bytes, etag: `v${++version}` })
	ids.forEach((fileId) => put(fileId, bytesOf('0.00')))
	const saves: SidecarSaveItem[][] = []
	const reported: SidecarFailure[][] = []
	/** `beforeSave` runs as a save arrives, before it is judged. */
	const hooks: { beforeSave?: (() => void) | undefined, unreachable?: boolean } = {}
	const beforeNextSave = (run: () => void) => (hooks.beforeSave = () => {
		hooks.beforeSave = undefined
		run()
	})
	const sync = useSidecarSync({
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupSidecars: async (fileIds) => {
			if (hooks.unreachable) {
				throw new Error('offline')
			}
			return fileIds.map((fileId): SidecarLookupAnswer => {
				const { bytes, etag } = held.get(Number(fileId))!
				return { result: 'read', bytes, etag, size: bytes.length, mtime: Number(etag.slice(1)) }
			})
		},
		lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
		saveSidecars: async (items) => {
			hooks.beforeSave?.()
			saves.push([...items])
			return items.map((item): SidecarSaveAnswer => {
				if (!('fileId' in item) || held.get(Number(item.fileId))!.etag !== item.etag) {
					return { result: 'changed' }
				}
				put(Number(item.fileId), item.bytes)
				return { result: 'saved', fileId: item.fileId, etag: `v${version}`, size: item.bytes.length, mtime: version }
			})
		},
	}, () => CANONICAL_TIME, (failed) => reported.push(failed))
	const property = (fileId: number, name: string) => textOf(readXmp(held.get(fileId)!.bytes), name)
	const reloaded: string[] = []
	const context: PasteContext = {
		read: async (picture, fresh) => {
			const answer = await sync.readEdit(picture, SIZE, { kind: 'rendered' }, 1, fresh)
			return 'failed' in answer ? answer : { edit: writeOf(answer.read.settings, answer.orientation), foreign: answer.read.foreign }
		},
		write: async (changes, asRead) => (await sync.writeEdit(changes.map(({ picture }) => picture), (of) => changes.find(({ picture }) => picture === of)!.edit, asRead)).failed,
		edits: usePictureEdits<Picture<ListingEntry>>({ read: async (picture) => {
			reloaded.push(picture.baseName)
			return null
		}, statedOf: () => null }),
		flush: async () => undefined,
		pending: shallowRef(0),
	}
	return { sync, context, put, hooks, beforeNextSave, saves, reported, reloaded, property }
}

/** Pastes an exposure of 1 through the sync, so it holds the saved bytes, and answers the change to take back. */
async function pasted(at: ReturnType<typeof server>, picture = LONE): Promise<EditChange> {
	const change = { picture, before: writeOf(exposed(0)), after: writeOf(exposed(1)) }
	await at.sync.writeEdit([picture], () => change.after)
	at.saves.length = 0
	return change
}

const undo = (at: ReturnType<typeof server>, change: EditChange) => takeBack([change], { context: at.context, onAnswer: () => undefined, isStopped: () => false })

describe('takeBack against the server', () => {
	// spec: EDIT-006.12
	it('leaves a photo whose sidecar holds an edit saved elsewhere since the paste', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.put(JPG, bytesOf('+2.00'))

		const answer = await undo(at, change)

		expect(answer.skipped).toEqual([{ picture: LONE, reason: 'changed' }])
		expect(answer.taken).toEqual([])
		expect(at.saves).toEqual([])
		expect(at.property(JPG, 'crs:Exposure2012')).toBe('+2.00')
		expect(at.reloaded).toEqual([LONE.baseName])
	})

	// spec: EDIT-006.12
	it('reads again when the save answers changed, and leaves the edit saved in between', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.beforeNextSave(() => at.put(JPG, bytesOf('+2.00')))

		const answer = await undo(at, change)

		expect(answer.skipped).toEqual([{ picture: LONE, reason: 'changed' }])
		expect(at.saves).toHaveLength(1)
		expect(at.property(JPG, 'crs:Exposure2012')).toBe('+2.00')
		expect(at.reported).toEqual([])
	})

	// spec: EDIT-006.12
	it('takes the paste back over a change elsewhere that left the edit, and keeps that change', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.beforeNextSave(() => at.put(JPG, bytesOf('+1.00', { 'xmp:Rating': '4' })))

		const answer = await undo(at, change)

		expect(answer.taken).toHaveLength(1)
		expect(at.saves).toHaveLength(2)
		expect([at.property(JPG, 'crs:Exposure2012'), at.property(JPG, 'xmp:Rating')]).toEqual([undefined, '4'])
	})

	// spec: EDIT-006.12
	it('judges the sidecar of a pair that changed, not the one it has just written', async () => {
		const at = server([JPG, CR3])
		const change = await pasted(at, PAIR)
		at.beforeNextSave(() => at.put(CR3, bytesOf('+2.00')))

		const answer = await undo(at, change)

		expect(answer.skipped).toEqual([{ picture: PAIR, reason: 'changed' }])
		expect(at.property(CR3, 'crs:Exposure2012')).toBe('+2.00')
		expect(at.saves).toHaveLength(1)
	})

	// spec: EDIT-006.12
	it('counts a photo as failed that changes again under the second save', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		let rating = 1
		at.hooks.beforeSave = () => at.put(JPG, bytesOf('+1.00', { 'xmp:Rating': String(++rating) }))

		const answer = await undo(at, change)

		expect(answer.failed).toEqual([{ picture: LONE, path: '/P/IMG_1.JPG.xmp', reason: 'changed' }])
		expect(answer.left).toEqual([change])
		expect(at.property(JPG, 'crs:Exposure2012')).toBe('+1.00')
	})

	// spec: EDIT-006.12
	it('does not judge by the bytes of this visit when the server cannot be read', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.hooks.unreachable = true

		const answer = await undo(at, change)

		expect(answer.failed.map(({ reason }) => reason)).toEqual(['unreachable'])
		expect(at.saves).toEqual([])
	})
})

describe('takeBack against the server: turns', () => {
	// spec: EDIT-006.12
	it('leaves a turned photo that was turned again elsewhere', async () => {
		const at = server([JPG])
		const change = { picture: LONE, before: writeOf(exposed(0)), after: writeOf(exposed(1), 6) }
		at.put(JPG, bytesOf('+1.00', { 'tiff:Orientation': '3' }))

		const answer = await undo(at, change)

		expect(answer.skipped).toEqual([{ picture: LONE, reason: 'changed' }])
		expect(at.saves).toEqual([])
	})
})
