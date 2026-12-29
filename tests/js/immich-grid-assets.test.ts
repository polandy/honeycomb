// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichCopy } from '../../src/immich/immich-copy.ts'
import type { Decision } from '../../src/logic/decision.ts'
import type { SourceEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { gridAssets, inNextcloudOf } from '../../src/immich/immich-grid-assets.ts'
import { assetPicture } from '../../src/logic/immich-asset.ts'
import { immichEntry } from './logic/immich-fixtures.ts'

const assetOf = (assetId: string, name: string, fileId: number) => assetPicture(immichEntry(assetId, { name }), fileId, '2026-11-20')
const COPIED = assetOf('a1', 'IMG_1.jpg', 1)
const NEW = assetOf('a2', 'IMG_2.jpg', 2)
const DECISION: Decision = { flag: 'picked', rating: 3, colourLabel: null, keepRaw: false }

const FILE: SourceEntry = { fileId: 3, path: 'Photos/DSC_1.jpg', mtime: 0, mime: 'image/jpeg', captureTime: null, orientation: null, width: null, height: null, camera: null, flag: null, keepRaw: null, flagUpdated: null }
const GROUP = { folder: 'Photos', baseName: 'DSC_1', sidecars: [], ambiguous: false }
const folderPhoto: Picture<SourceEntry> = { ...GROUP, rendered: FILE, raw: null }
const rawOnly: Picture<SourceEntry> = { ...GROUP, rendered: null, raw: FILE }
/** A move that has copied the first asset only. */
const copy = { inNextcloud: (asset: { assetId: string }) => asset.assetId === 'a1' } as ImmichCopy

describe('inNextcloudOf', () => {
	it('says so only for an Immich asset the move has copied', () => {
		expect([COPIED, NEW, folderPhoto, rawOnly].map((picture) => inNextcloudOf(copy, picture))).toEqual([true, false, false, false])
		expect(inNextcloudOf(undefined, COPIED)).toBe(false)
	})
})

describe('gridAssets', () => {
	it('answers each Immich asset with its decision and whether it is in Nextcloud, and nothing else', () => {
		const assets = gridAssets([COPIED, folderPhoto, rawOnly, NEW], () => DECISION, copy)

		expect(assets).toEqual([
			{ assetId: 'a1', name: 'IMG_1.jpg', decision: DECISION, inNextcloud: true },
			{ assetId: 'a2', name: 'IMG_2.jpg', decision: DECISION, inNextcloud: false },
		])
		expect(gridAssets([COPIED], () => DECISION, undefined)[0]!.inNextcloud).toBe(false)
	})
})
