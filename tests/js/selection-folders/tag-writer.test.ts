// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarLookupAnswer } from '../../../src/logic/sidecar-sync.ts'
import type { TagChange } from '../../../src/logic/tag.ts'

import { globSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { planSaves } from '../../../src/logic/sidecar-sync.ts'
import { PREFERRED_PREFIXES } from '../../../src/logic/xmp/model.ts'
import { pictureResolver } from '../../../src/selection-folders/tag-pictures.ts'
import pictures from '../../fixtures/tag-writer/pictures.json' with { type: 'json' }
import { listingEntry } from '../logic/listing-entries.ts'
import { CANONICAL_TIME, fixtureBytes } from '../logic/xmp/xmp-builders.ts'

/** What `tests/php/SelectionFolders/Xmp/TagWriterParityTest.php` reads: `npx vitest run -u` writes it anew after a change of the writer. */
const GOLDEN = '../../fixtures/tag-writer/written.json'
const OWN = 'tests/fixtures/tag-writer/sidecars'
const FOLDER = '/p'
const ADDED: TagChange = { added: ['Selektion/Käse & <Brot> "2010"/Tag\'s', 'Selektion/trip-a-2010'], removed: [] }
const REMOVED: TagChange = { added: [], removed: ADDED.added }

interface Case {
	readonly photos: readonly string[]
	readonly sidecars?: Readonly<Record<string, { readonly fixture: string, readonly mtime: number }>>
	readonly embedded?: string
	readonly added: readonly string[]
	readonly removed: readonly string[]
}

/** The sidecars of every XMP test and those of this one, as paths below `tests/fixtures/xmp`. */
const FIXTURES = [...globSync('**/*.xmp', { cwd: 'tests/fixtures/xmp' }), ...globSync('*.xmp', { cwd: OWN }).map((name) => `../tag-writer/sidecars/${name}`)].sort()
const textOf = (bytes: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)

/** What the writer makes of the picture: the text of each sidecar written and the reason of each it refused. */
function written(picture: Picture<ListingEntry>, sidecars: ReadonlyMap<string, Uint8Array>, embedded: Uint8Array | null, change: TagChange): Record<string, string> {
	const answers = new Map(picture.sidecars.map(({ fileId, path, etag, size, mtime }): [number, SidecarLookupAnswer] => [fileId, { result: 'read', bytes: sidecars.get(path)!, etag, size, mtime }]))
	const inJpeg = embedded === null ? { result: 'none' as const } : { result: 'read' as const, bytes: embedded }
	const { saves, failed } = planSaves(picture, { tags: change }, new Map(), answers, CANONICAL_TIME, undefined, new Map([[picture.rendered?.fileId ?? 0, inJpeg]]))
	return Object.fromEntries([...saves.map(({ path, item }) => [path, textOf(item.bytes)]), ...failed.map(({ path, reason }) => [path, `refused: ${reason}`])])
}

/** The picture of the first photo of the folder. */
async function pictureOf(photos: readonly string[], sidecars: Readonly<Record<string, { readonly mtime: number }>>): Promise<Picture<ListingEntry>> {
	const entries = [
		...photos.map((name, at) => listingEntry(at + 1, `${FOLDER}/${name}`, { mtime: 7 })),
		...Object.entries(sidecars).map(([name, { mtime }], at) => listingEntry(at + 101, `${FOLDER}/${name}`, { mtime, mime: 'application/xml' })),
	]
	const lookUp = pictureResolver(async () => new Map([[1, `${FOLDER}/${photos[0]}`]]), async () => entries, () => DEFAULT_PAIRING_SETTINGS)()
	return (await lookUp([{ folderId: 1, fileId: 1, path: '', tags: [] }])).get(1)!
}

/** Adds, adds again, removes, and removes what is not there, on one sidecar; an unchanged sidecar is no write. */
async function changes(bytes: Uint8Array): Promise<Record<string, Record<string, string>>> {
	const picture = await pictureOf(['IMG_1.jpg'], { 'IMG_1.jpg.xmp': { mtime: 5 } })
	const path = `${FOLDER}/IMG_1.jpg.xmp`
	const change = (from: Uint8Array, by: TagChange) => written(picture, new Map([[path, from]]), null, by)
	const add = change(bytes, ADDED)
	const removeMissing = change(bytes, REMOVED)
	if (add[path]!.startsWith('refused: ')) {
		return { add, removeMissing }
	}
	const tagged = new TextEncoder().encode(add[path])
	return { add, addAgain: change(tagged, ADDED), remove: change(tagged, REMOVED), removeMissing }
}

describe('the tag writer both languages have', () => {
	// spec: SELFOLDERS-004.15
	it('writes what the golden file holds, which the PHP writer is held against', async () => {
		const sidecars: Record<string, unknown> = {}
		for (const name of FIXTURES) {
			sidecars[name] = await changes(fixtureBytes(name))
		}
		const cases: Record<string, unknown> = {}
		for (const [name, one] of Object.entries(pictures as Record<string, Case>)) {
			const bytes = new Map(Object.entries(one.sidecars ?? {}).map(([file, { fixture }]) => [`${FOLDER}/${file}`, fixtureBytes(fixture)]))
			cases[name] = written(await pictureOf(one.photos, one.sidecars ?? {}), bytes, one.embedded === undefined ? null : fixtureBytes(one.embedded), one)
		}

		const golden = { change: ADDED.added, time: new Date(CANONICAL_TIME.epochMs).toISOString(), prefixes: Object.fromEntries(PREFERRED_PREFIXES), sidecars, pictures: cases }
		await expect(`${JSON.stringify(golden, null, '\t')}\n`).toMatchFileSnapshot(GOLDEN)
	})
})
