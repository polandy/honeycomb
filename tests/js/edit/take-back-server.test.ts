// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditChange } from '../../../src/logic/undo.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { takeBack } from '../../../src/edit/take-back.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { logger } from '../../../src/shared/logger.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { exposed, pairOf, photo, writeOf } from './edit-fakes.ts'
import { bytesOf, CREATED, server } from './sidecar-server.ts'

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

const LONE = photo(1)
const PAIR = pairOf(1)
const JPG = 101
const CR3 = 102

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

describe('takeBack against the server: saves and deletes under the undo', () => {
	// spec: EDIT-006.12
	it('leaves an edit saved in this tab while the sidecar is looked up', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.hooks.duringLookup = () => at.sync.writeEdit([LONE], () => writeOf(exposed(2)))

		const answer = await undo(at, change)

		expect(answer.skipped).toEqual([{ picture: LONE, reason: 'changed' }])
		expect(at.property(JPG, 'crs:Exposure2012')).toBe('+2.00')
	})

	// spec: EDIT-006.12
	it('takes back a photo whose sidecar the paste created and another device deleted', async () => {
		const bare = pictureOf(listingEntry(1, '/P/IMG_1.JPG'))
		const at = server([])
		const change = { picture: bare, before: writeOf(null), after: writeOf(exposed(1)) }
		await at.sync.writeEdit([bare], () => change.after)
		at.drop(CREATED)

		const answer = await undo(at, change)

		expect(answer.failed).toEqual([])
		expect(answer.taken).toHaveLength(1)
	})
})

describe('takeBack against the server: a listed sidecar deleted elsewhere', () => {
	// spec: EDIT-006.12
	it('counts the photo as failed and writes nothing', async () => {
		const at = server([JPG])
		const change = await pasted(at)
		at.drop(JPG)

		const answer = await undo(at, change)

		expect(answer.failed).toEqual([{ picture: LONE, path: '/P/IMG_1.JPG.xmp', reason: 'notFound' }])
		expect(answer.left).toEqual([change])
		expect(at.saves).toEqual([])
	})
})

describe('a rating written in the pass of an undo', () => {
	const rate = (at: ReturnType<typeof server>) => at.sync.write([LONE], () => ({ ...UNDECIDED, rating: 5 }), ['rating'])
	const putBack = (at: ReturnType<typeof server>) => at.sync.writeEdit([LONE], () => writeOf(exposed(0)), true)

	// spec: XMP-003.8, EDIT-006.12
	it('is merged over a sidecar changed meanwhile, which the edit is not', async () => {
		const at = server([JPG])
		await pasted(at)
		at.beforeNextSave(() => at.put(JPG, bytesOf('+2.00')))

		const [edit, rating] = await Promise.all([putBack(at), rate(at)])

		expect(edit.failed.map(({ reason }) => reason)).toEqual(['changed'])
		expect(rating).toEqual({ written: 1, failed: [] })
		expect([at.property(JPG, 'crs:Exposure2012'), at.property(JPG, 'xmp:Rating')]).toEqual(['+2.00', '5'])
	})

	// spec: EDIT-006.12
	it('leaves the turn of the undo out of a sidecar changed meanwhile', async () => {
		const at = server([JPG])
		await pasted(at)
		at.beforeNextSave(() => at.put(JPG, bytesOf('+2.00', { 'tiff:Orientation': '3' })))

		await Promise.all([at.sync.writeOrientation([LONE], () => 6, true), putBack(at), rate(at)])

		expect([at.property(JPG, 'crs:Exposure2012'), at.property(JPG, 'tiff:Orientation'), at.property(JPG, 'xmp:Rating')]).toEqual(['+2.00', '3', '5'])
	})

	// spec: XMP-003.8
	it('is reported when it cannot be written either', async () => {
		const at = server([JPG])
		await pasted(at)
		let exposure = 1
		at.hooks.beforeSave = () => at.put(JPG, bytesOf(`+${++exposure}.00`))

		const [, rating] = await Promise.all([putBack(at), rate(at)])

		expect(rating.failed.map(({ reason, fields }) => [reason, fields])).toEqual([['changed', ['rating']]])
		expect(at.reported).toEqual([rating.failed])
	})
})
