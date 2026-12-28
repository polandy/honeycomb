// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportedFile, storeExport } from '../../../src/api/index.ts'
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'

import { buildJpeg, fullJpeg, JFIF } from '../../fixtures/edit/export/originals.ts'
import { SIZE } from './edit-fakes.ts'

type Copy = Parameters<typeof storeExport>[0]

export const RUN_OPTIONS = { folder: '/Prints', size: 'original', quality: 'high', removeLocation: false } as const

/** What a fake run does with a photo, by its name; without an entry it goes well. */
export interface RunFaults {
	readonly load?: Readonly<Record<string, () => Error>>
	readonly render?: Readonly<Record<string, () => Error>>
	readonly store?: Readonly<Record<string, () => Error>>
	/** The bytes of a photo's original. */
	readonly originals?: Readonly<Record<string, Uint8Array>>
	/** The pixels of a photo. */
	readonly sizes?: Readonly<Record<string, Size>>
	/** Held before the answer of the upload of a name. */
	readonly hold?: (copy: Copy) => Promise<void>
	/** The name the server gives. */
	readonly rename?: (name: string) => string
}

/** The photo's part and the server of a run, which record every step in its order and what is in memory. */
export function fakeRun({ load = {}, render = {}, store = {}, originals = {}, sizes = {}, hold = async () => undefined, rename = (name) => name }: RunFaults = {}) {
	const order: string[] = []
	const sent: Copy[] = []
	const named = new Map<EditSource, string>()
	let open = 0
	let most = 0
	const fail = (faults: Readonly<Record<string, () => Error>>, name: string) => {
		if (faults[name] !== undefined) {
			throw faults[name]()
		}
	}
	const seams = {
		loadSource: async ({ baseName }: { readonly baseName: string }) => {
			order.push(`load ${baseName}`)
			fail(load, baseName)
			open += 1
			most = Math.max(most, open)
			const size = sizes[baseName] ?? SIZE
			const source: EditSource = { kind: 'rendered', ...size, aux: { at: () => ({}) } as never, pixels: { ...size, close: () => {
				open -= 1
				order.push(`free ${baseName}`)
			} } }
			named.set(source, baseName)
			return { source, original: originals[baseName] ?? fullJpeg(true) }
		},
		render: async (source: EditSource, _settings: unknown, size: Size, quality: number) => {
			const name = named.get(source)!
			order.push(`render ${name} ${size.width}x${size.height} ${quality}`)
			fail(render, name)
			return buildJpeg(size.width, size.height, [JFIF])
		},
		store: async (copy: Copy): Promise<ExportedFile> => {
			order.push(`store ${copy.name}`)
			sent.push(copy)
			await hold(copy)
			fail(store, copy.name)
			const name = rename(copy.name)
			return { fileId: 500 + sent.length, etag: `e${sent.length}`, path: `${copy.folder}/${name}`, name }
		},
	}
	return { order, sent, seams, inMemory: () => ({ open, most }) }
}
