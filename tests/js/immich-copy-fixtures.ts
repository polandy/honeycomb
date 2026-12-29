// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyPictureRequest, CopyRequest } from '../../src/api/immich-copy.ts'
import type { CopyAssetFacts } from '../../src/logic/immich-copy-pictures.ts'
import type { CheckAnswer } from '../../src/logic/immich-copy-plan.ts'
import type { CopyAnswer } from '../../src/logic/immich-copy-queue.ts'
import type { RemovalResult, RestoreResult } from '../../src/logic/immich-remove-queue.ts'
import type { WriteCheck } from '../../src/logic/immich-write-run.ts'

import { flushPromises } from '@vue/test-utils'
import { useImmichCopy } from '../../src/immich/immich-copy.ts'
import { fakeStorage } from './app-cull.ts'
import { facts } from './logic/immich-copy-fixtures.ts'

/** 2026-08-02 12:00 UTC, the clock of the copy. */
export const NOW = Date.parse('2026-08-02T12:00:00Z')

/** The trip in Immich: a Pixel photo in July, a RAW+JPEG pair and a live photo in August, and a rejected photo. */
export const TRIP: readonly CopyAssetFacts[] = [
	facts('p1', 'PXL_20260731_101500123.jpg', '2026-07-31T10:15:00'),
	facts('r', 'DSCF1234.RAF', '2026-08-01T09:02:11', { model: 'X-T5', size: 5200 }),
	facts('j', 'DSCF1234.JPG', '2026-08-01T09:02:11', { model: 'X-T5', size: 1200 }),
	facts('s', 'IMG_4402.HEIC', '2026-08-01T18:30:05', { model: 'iPhone 15 Pro', kind: 'live', motionId: 'm' }),
	facts('m', 'IMG_4402.MOV', '2026-08-01T18:30:05', { model: 'iPhone 15 Pro', kind: 'video', size: 4600 }),
	facts('x', 'IMG_4405.HEIC', '2026-08-01T18:31:40', { model: 'iPhone 15 Pro' }),
]

/** The copy over fake endpoints that answer the trip's facts, `answers` for the check, `copy` per picture, Immich's check and `remove` per block. */
export function fakeCopy(options: { answers?: (pictures: readonly CopyPictureRequest[]) => CheckAnswer[], writable?: boolean, copy?: (request: CopyRequest) => CopyAnswer, stored?: Record<string, string>, factsFail?: boolean, writeCheck?: (assetIds: readonly string[]) => WriteCheck, remove?: (assetIds: readonly string[]) => RemovalResult[], restore?: (assetIds: readonly string[]) => RestoreResult[] | Promise<RestoreResult[]>, protect?: boolean } = {}) {
	const checks: { target: string, pictures: readonly CopyPictureRequest[] }[] = []
	const copies: CopyRequest[] = []
	const removals: string[][] = []
	const restores: string[][] = []
	const registered: string[] = []
	const copy = useImmichCopy({
		api: {
			facts: async (_connectionId, assetIds) => {
				if (options.factsFail === true) {
					throw new Error('Immich is down')
				}
				return TRIP.filter(({ assetId }) => assetIds.includes(assetId) || TRIP.some((each) => assetIds.includes(each.assetId) && each.motionId === assetId))
			},
			check: async (_connectionId, target, pictures) => {
				checks.push({ target, pictures })
				return { writable: options.writable ?? true, answers: options.answers?.(pictures) ?? pictures.map(() => ({ state: 'new', suffix: null })) }
			},
			copy: async (_connectionId, request) => {
				copies.push(request)
				return options.copy?.(request) ?? { status: 'verified', folder: `Photos/${request.picture.folder}`, files: [`${request.picture.name}.${request.picture.files[0]!.extension}`] }
			},
			lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
			saveSidecars: async (items) => items.map(() => ({ result: 'saved', fileId: 1, etag: 'e', size: 1, mtime: 1 })),
			writeCheck: async (_connectionId, assetIds) => options.writeCheck?.(assetIds) ?? { assets: [], canDelete: true },
			remove: async (_connectionId, assetIds) => {
				removals.push([...assetIds])
				return options.remove?.(assetIds) ?? assetIds.map((assetId) => ({ assetId, state: 'removed' as const }))
			},
			restore: async (_connectionId, assetIds) => {
				restores.push([...assetIds])
				return await options.restore?.(assetIds) ?? assetIds.map((assetId) => ({ assetId, state: 'restored' as const }))
			},
		},
		originalsProtected: options.protect ?? false,
		storage: fakeStorage(options.stored ?? {}),
		user: 'alice',
		now: () => NOW,
		listFolders: async () => [],
		register: (job) => registered.push(job.kind),
	})
	return { copy, checks, copies, removals, restores, registered }
}

/** The trip's assets as selected in the grid, `x` rejected and the RAW picked with 4 stars. */
export const SELECTION = [
	{ assetId: 'p1', decision: { flag: 'unflagged', rating: 0, colourLabel: null, keepRaw: false } },
	{ assetId: 'r', decision: { flag: 'picked', rating: 4, colourLabel: null, keepRaw: true } },
	{ assetId: 'j', decision: { flag: 'unflagged', rating: 0, colourLabel: null, keepRaw: false } },
	{ assetId: 's', decision: { flag: 'unflagged', rating: 0, colourLabel: null, keepRaw: false } },
	{ assetId: 'x', decision: { flag: 'rejected', rating: 0, colourLabel: null, keepRaw: false } },
] as const

/** Waits for the flow's promises. */
export async function flushed() {
	for (let tick = 0; tick < 10; tick++) {
		await flushPromises()
	}
}
