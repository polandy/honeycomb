// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { sidecarValues } from '../../src/logic/xmp/decision.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { useRotation } from '../../src/sidecars/rotation-flow.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'
import { CANONICAL_TIME, packetOf } from './logic/xmp/xmp-builders.ts'

const PAIR = pictureOf(listingEntry(1, '/P/IMG_0001.NEF'), listingEntry(2, '/P/IMG_0001.JPG'), listingEntry(11, '/P/IMG_0001.NEF.xmp'))
const LONE = pictureOf(listingEntry(3, '/P/IMG_0002.JPG'))
const RATED = serializeXmp(packetOf({ 'xmp:Rating': '3' }), CANONICAL_TIME)

/** A sync over a sidecar of RATED that records what it saves. */
function sync() {
	const saves: SidecarSaveItem[] = []
	const sidecars = useSidecarSync({
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupSidecars: async (fileIds) => fileIds.map(() => ({ result: 'read', bytes: RATED, etag: 'e', size: RATED.length, mtime: 100 })),
		lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
		saveSidecars: async (items) => {
			saves.push(...items)
			return items.map((item): SidecarSaveAnswer => ({ result: 'saved', fileId: 'fileId' in item ? item.fileId : 30, etag: 's', size: 1, mtime: 1 }))
		},
	}, () => CANONICAL_TIME, () => {})
	return { sidecars, saves }
}

describe('useSidecarSync: writeOrientation', () => {
	// spec: LOUPE-004.4
	it('writes the orientation into every sidecar of the picture, creating the JPEG\'s, and keeps the rating', async () => {
		const { sidecars, saves } = sync()

		expect(await sidecars.writeOrientation([PAIR], () => 6)).toEqual({ written: 1, failed: [] })

		expect(saves.map((item) => ('fileId' in item ? item.fileId : item.path))).toEqual([11, '/P/IMG_0001.JPG.xmp'])
		expect(saves.map((item) => sidecarValues(readXmp(item.bytes)))).toEqual([
			expect.objectContaining({ rating: 3, orientation: 6 }),
			expect.objectContaining({ rating: null, orientation: 6 }),
		])
	})

	// spec: LOUPE-004.4
	it('writes no decision field, so a rating a sidecar lacks is not invented', async () => {
		const { sidecars, saves } = sync()

		await sidecars.writeOrientation([PAIR], () => 8)

		expect(sidecarValues(readXmp(saves[1]!.bytes))).toEqual({ rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: 8 })
	})

	// spec: LOUPE-004.4
	it('writes the latest orientation of two turns in one pass', async () => {
		const { sidecars, saves } = sync()

		await Promise.all([sidecars.writeOrientation([PAIR], () => 6), sidecars.writeOrientation([PAIR], () => 3)])

		expect(saves.map((item) => sidecarValues(readXmp(item.bytes)).orientation)).toEqual([3, 3])
	})
})

describe('useRotation over the sidecar sync', () => {
	// spec: LOUPE-004.4
	it('stays turned after the write created the sidecar, and turns on from there', async () => {
		const { sidecars, saves } = sync()
		const rotation = useRotation(sidecars.rows, sidecars.writeOrientation, sidecars.current)

		await rotation.rotate(LONE, 'right')

		expect(rotation.turnOf(LONE)).toEqual({ css: 'matrix(0, 1, -1, 0, 0, 0)', swapsAxes: true })

		await rotation.rotate(LONE, 'right')

		expect(sidecarValues(readXmp(saves.at(-1)!.bytes)).orientation).toBe(3)
		expect(rotation.turnOf(LONE).css).toBe('matrix(-1, 0, 0, -1, 0, 0)')
	})
})
