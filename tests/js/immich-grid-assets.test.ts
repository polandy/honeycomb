// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichCopy } from '../../src/immich/immich-copy.ts'
import type { Decision } from '../../src/logic/decision.ts'
import type { SourceEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { gridAssets, inNextcloudOf } from '../../src/immich/immich-grid-assets.ts'
import { immichEntry } from './logic/immich-fixtures.ts'

const entryOf = (assetId: string, name: string) => ({ asset: immichEntry(assetId, { name }) }) as unknown as SourceEntry
const COPIED = entryOf('a1', 'IMG_1.jpg')
const NEW = entryOf('a2', 'IMG_2.jpg')
const DECISION: Decision = { flag: 'picked', rating: 3, colourLabel: null, keepRaw: false }

const pictureOf = (rendered: SourceEntry | null) => ({ rendered }) as Picture<SourceEntry>
const folderPhoto = pictureOf({ name: 'DSC_1.jpg' } as unknown as SourceEntry)
/** A move that has copied the first asset only. */
const copy = { inNextcloud: (asset: { assetId: string }) => asset.assetId === 'a1' } as ImmichCopy

describe('inNextcloudOf', () => {
	// spec: IMMICH-009.17
	it('says so only for an Immich asset the move has copied', () => {
		expect([pictureOf(COPIED), pictureOf(NEW), folderPhoto, pictureOf(null)].map((picture) => inNextcloudOf(copy, picture))).toEqual([true, false, false, false])
		expect(inNextcloudOf(undefined, pictureOf(COPIED))).toBe(false)
	})
})

describe('gridAssets', () => {
	// spec: IMMICH-008.1, IMMICH-009.18
	it('answers each Immich asset with its decision and whether it is in Nextcloud, and nothing else', () => {
		const assets = gridAssets([pictureOf(COPIED), folderPhoto, pictureOf(null), pictureOf(NEW)], () => DECISION, copy)

		expect(assets).toEqual([
			{ assetId: 'a1', name: 'IMG_1.jpg', decision: DECISION, inNextcloud: true },
			{ assetId: 'a2', name: 'IMG_2.jpg', decision: DECISION, inNextcloud: false },
		])
		expect(gridAssets([pictureOf(COPIED)], () => DECISION, undefined)[0]!.inNextcloud).toBe(false)
	})
})
