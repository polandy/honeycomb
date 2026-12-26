// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { MoveFlowContext } from '../../src/move/move-flow-context.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../src/logic/pairing.ts'
import { freshCheck } from '../../src/shared/fresh-check-run.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { allMoved, moveFlow } from './move-fixtures.ts'

const RAW = listingEntry(1, '/Trip/IMG_1.CR3', { size: 2048 })
const JPEG = listingEntry(2, '/Trip/IMG_1.JPG', { size: 1024 })
const SECOND = listingEntry(4, '/Trip/IMG_2.JPG', { size: 1024 })
const ADDED = listingEntry(30, '/Trip/IMG_1.JPG.xmp', { etag: 'added-30' })
const LISTED = [RAW, JPEG, SECOND]

/** The fresh check over a folder that holds what `held` says now; null fails its listing. */
function checkOf(held: () => readonly ListingEntry[] | null): MoveFlowContext['check'] {
	return freshCheck({ list: async () => {
		const entries = held()
		if (entries === null) {
			throw new Error('offline')
		}
		return { listings: [{ entries }] }
	} }, { pairing: () => DEFAULT_PAIRING_SETTINGS, writable: () => true, seedSidecar: async () => true })
}

/** A flow over both photos, its dialog open on them with a checked target. */
async function opened(held: () => readonly ListingEntry[] | null, options: Parameters<typeof moveFlow>[1] = {}, answer = allMoved()) {
	const flow = moveFlow(answer, { listed: LISTED, check: checkOf(held), ...options })
	flow.moving.open([flow.pair, flow.single])
	flow.moving.choose('/Out')
	await flushPromises()
	return flow
}

const idsOf = (request: readonly (readonly { readonly fileId: number }[])[]) => request.map((files) => files.map(({ fileId }) => fileId))
const failedOf = ({ moving }: ReturnType<typeof moveFlow>) => moving.report.value?.failed.map(({ file, result }) => [file.entry.path, result])

describe('useMoveFlow: the listing right before the move', () => {
	// spec: MOVE-004.42
	it('sends a sidecar another program added since the listing along with its picture, and brings it back', async () => {
		const flow = await opened(() => [...LISTED, ADDED])

		await flow.moving.confirm()

		expect(idsOf(flow.sent[0]!)).toEqual([[2, 1, 30], [4]])
		expect(flow.sent[0]![0]).toContainEqual({ fileId: 30, etag: 'added-30', path: '/Out/IMG_1.JPG.xmp' })
		expect(flow.toasts.at(-1)!.message).toBe('Moved 2 photos to Out')
		flow.toasts.at(-1)!.action!.run()
		await flushPromises()
		expect(flow.entries.value.map(({ path }) => path)).toContain('/Trip/IMG_1.JPG.xmp')
	})

	// spec: MOVE-004.42
	it('suffixes the whole picture when the name of the added sidecar is taken in the target', async () => {
		const flow = await opened(() => [...LISTED, ADDED], { held: ['IMG_1.JPG.xmp'] })

		await flow.moving.confirm()

		expect(flow.sent[0]![0]!.map(({ path }) => path)).toEqual(['/Out/IMG_1-2.JPG', '/Out/IMG_1-2.CR3', '/Out/IMG_1-2.JPG.xmp'])
	})

	// spec: MOVE-004.42
	it('keeps the ETag of a sidecar it knows, so the server still refuses one changed since', async () => {
		const known = listingEntry(11, '/Trip/IMG_1.CR3.xmp', { etag: 'known' })
		const flow = await opened(() => [...LISTED, { ...known, etag: 'newer' }], { listed: [...LISTED, known] })

		await flow.moving.confirm()

		expect(flow.sent[0]![0]).toHaveLength(3)
		expect(flow.sent[0]![0]).toContainEqual({ fileId: 11, etag: 'known', path: '/Out/IMG_1.CR3.xmp' })
	})

	// spec: MOVE-004.39
	it('moves on when it goes to the background while the folder is still listed', async () => {
		let answer = () => {}
		const flow = moveFlow(allMoved(), { listed: LISTED, check: async (pictures) => {
			await new Promise<void>((resolve) => {
				answer = resolve
			})
			return { passed: pictures, skipped: [] }
		} })
		flow.moving.open([flow.pair, flow.single])
		flow.moving.choose('/Out')
		await flushPromises()
		const confirming = flow.moving.confirm()
		await flushPromises()

		flow.moving.background()
		expect(flow.moving.pictures.value).toBeNull()
		answer()
		await confirming

		expect(flow.errors).toEqual([])
		expect(idsOf(flow.sent.flat())).toEqual([[2, 1], [4]])
		expect(flow.moving.job.row()?.status).toBe('done')
		flow.moving.open([flow.pair])
		expect(flow.moving.pictures.value).toEqual([flow.pair])
	})

	// spec: MOVE-004.43
	it('leaves a picture whose files changed, names it in the report and moves the others', async () => {
		const flow = await opened(() => [RAW, SECOND])

		await flow.moving.confirm()

		expect(idsOf(flow.sent.flat())).toEqual([[4]])
		expect(failedOf(flow)).toEqual([['/Trip/IMG_1.JPG', 'changed'], ['/Trip/IMG_1.CR3', 'changed']])
		expect(flow.errors).toEqual(['Moved 1 file to Out · 2 failed'])
		expect(flow.pictures.value).toEqual([flow.pair])
	})

	// spec: MOVE-004.43
	it('sends nothing when the folder cannot be listed, and Retry lists it again', async () => {
		let held: readonly ListingEntry[] | null = null
		const flow = await opened(() => held)

		await flow.moving.confirm()
		expect(flow.sent).toEqual([])
		expect(failedOf(flow)?.map(([, result]) => result)).toEqual(['notSent', 'notSent', 'notSent'])

		held = LISTED
		await flow.moving.retry()

		expect(idsOf(flow.sent.flat())).toEqual([[2, 1], [4]])
		expect(flow.pictures.value).toEqual([])
	})

	// spec: MOVE-004.43
	it('leaves a picture on Retry that got a sidecar the plan has no name for', async () => {
		let held: readonly ListingEntry[] | null = null
		const flow = await opened(() => held)
		await flow.moving.confirm()

		held = [...LISTED, ADDED]
		await flow.moving.retry()

		expect(idsOf(flow.sent.flat())).toEqual([[4]])
		flow.moving.job.open?.()
		expect(failedOf(flow)).toEqual([['/Trip/IMG_1.JPG', 'changed'], ['/Trip/IMG_1.CR3', 'changed']])
	})

	// spec: MOVE-004.43
	it('moves the rest of a half-moved picture on Retry', async () => {
		let held = LISTED
		let failing = true
		const flow = await opened(() => held, {}, async (request) => (await allMoved()(request)).map((files) => files.map((file) => (failing && file.fileId === 2 ? { fileId: 2, result: 'locked', replaced: false } : file))))
		await flow.moving.confirm()
		expect(failedOf(flow)).toEqual([['/Trip/IMG_1.JPG', 'locked']])

		held = [JPEG]
		failing = false
		await flow.moving.retry()

		expect(idsOf(flow.sent.at(-1)!)).toEqual([[2]])
		expect(flow.pictures.value).toEqual([])
	})

	// spec: MOVE-004.43
	it('checks again before it replaces for good', async () => {
		let held = LISTED
		const flow = await opened(() => held, { held: ['IMG_2.JPG'] }, async (request) => (await allMoved()(request)).map((files) => files.map((file) => (file.fileId === 4 ? { fileId: 4, result: 'tooLarge', replaced: false } : file))))
		flow.moving.setAll('replace')
		await flow.moving.confirm()
		expect(flow.moving.warning.value).toHaveLength(1)

		held = [...LISTED, listingEntry(31, '/Trip/IMG_2.JPG.xmp')]
		await flow.moving.replacePermanently()

		expect(flow.sent).toHaveLength(1)
		expect(failedOf(flow)).toEqual([['/Trip/IMG_2.JPG', 'changed']])
	})
})
