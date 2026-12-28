// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PairingSettings, Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS, PairingSettingsError, pairPictures, rawNamesAround } from '../../../src/logic/pairing.ts'
import { pairingSettings, parseSettings } from '../../../src/logic/settings.ts'
import exportNames from '../../fixtures/pairing/export-names.json' with { type: 'json' }
import vectors from '../../fixtures/pairing/vectors.json' with { type: 'json' }

interface Entry {
	readonly path: string
	readonly fileId: number
}

const VECTOR_DEFAULTS = vectors.defaults as PairingSettings

function entries(paths: readonly string[]): Entry[] {
	return paths.map((path, index) => ({ path, fileId: index + 1 }))
}

function asVector(picture: Picture<Entry>) {
	return {
		folder: picture.folder,
		raw: picture.raw?.path ?? null,
		rendered: picture.rendered?.path ?? null,
		sidecars: picture.sidecars.map((sidecar) => sidecar.path),
		ambiguous: picture.ambiguous,
	}
}

describe('pairPictures naming scheme', () => {
	const schemeOf = (paths: readonly string[]) => pairPictures(entries(paths), VECTOR_DEFAULTS).map((picture) => picture.sharedSidecars ?? false)

	// spec: XMP-003.52
	it.each([
		['shared sidecars only', ['a/IMG_1.NEF', 'a/IMG_1.xmp', 'a/IMG_2.NEF'], [true, true]],
		['member-named sidecars only', ['a/IMG_1.NEF', 'a/IMG_1.NEF.xmp', 'a/IMG_2.NEF'], [false, false]],
		['both kinds, so no scheme', ['a/IMG_1.NEF', 'a/IMG_1.xmp', 'a/IMG_2.NEF', 'a/IMG_2.NEF.xmp'], [false, false]],
		['no sidecar', ['a/IMG_1.NEF', 'a/IMG_2.NEF'], [false, false]],
		['darktable duplicates only', ['a/IMG_1.NEF', 'a/IMG_1_01.NEF.xmp'], [false]],
		['an ambiguous single\'s own sidecar, which says nothing about the naming', ['a/IMG_1.NEF', 'a/IMG_1.xmp', 'a/IMG_2.JPG', 'a/IMG_2.jpg', 'a/IMG_2.JPG.xmp'], [true, true, true]],
		['another folder with shared sidecars', ['a/IMG_1.NEF', 'b/IMG_1.NEF', 'b/IMG_1.xmp'], [false, true]],
	])('%s', (_, paths, expectedSchemes) => {
		expect(schemeOf(paths)).toEqual(expectedSchemes)
	})
})

describe('pairPictures on the shared vectors', () => {
	// spec: LISTING-002.1, LISTING-002.2, LISTING-002.3, LISTING-002.4, LISTING-002.5, LISTING-002.6, LISTING-002.7, LISTING-002.9, LISTING-002.12
	it.each(vectors.cases)('$name', (vector) => {
		const settings = { ...VECTOR_DEFAULTS, ...('settings' in vector ? vector.settings : {}) } as PairingSettings

		expect(pairPictures(entries(vector.files), settings).map(asVector)).toEqual(vector.pictures)
	})
})

describe('rawNamesAround on the vectors shared with the server', () => {
	// spec: EDIT-008.18
	it.each(exportNames.cases)('$name', ({ copy, files, pairs, ...rest }) => {
		const settings = pairingSettings(parseSettings('settings' in rest ? rest.settings : {}))
		const name = copy.slice(copy.lastIndexOf('/') + 1, -'.jpg'.length).toLowerCase()

		expect(rawNamesAround(files, copy, settings).has(name)).toBe(pairs)
	})
})

describe('pairPictures', () => {
	// spec: LISTING-002.8
	it('defaults to the RAW and rendered extensions of the requirements and the same folder mode', () => {
		expect(DEFAULT_PAIRING_SETTINGS).toEqual(VECTOR_DEFAULTS)
	})

	it('returns the caller\'s entries as members and sidecars', () => {
		const [raw, rendered, sidecar] = entries(['/P/A.NEF', '/P/A.JPG', '/P/A.xmp'])

		const [picture] = pairPictures([raw!, rendered!, sidecar!], DEFAULT_PAIRING_SETTINGS)

		expect(picture?.raw).toBe(raw)
		expect(picture?.rendered).toBe(rendered)
		expect(picture?.sidecars[0]).toBe(sidecar)
	})

	it.each([
		['the RAW member when there is one', ['/P/dsc_1.jpg', '/P/DSC_1.NEF'], 'DSC_1'],
		['the rendered member of a JPEG single', ['/P/2026.11.09.dsc_1.jpg'], '2026.11.09.dsc_1'],
	// spec: LISTING-002.2
	])('takes the base name as written from %s', (_member, paths, baseName) => {
		const [picture] = pairPictures(entries(paths), DEFAULT_PAIRING_SETTINGS)

		expect(picture?.baseName).toBe(baseName)
	})

	// spec: LISTING-002.7
	it('accepts extensions in any case and with a leading dot', () => {
		const settings = { ...DEFAULT_PAIRING_SETTINGS, rawExtensions: ['.NEF'], renderedExtensions: [' Jpg '] }

		const [picture] = pairPictures(entries(['/P/A.nef', '/P/A.JPG']), settings)

		expect(asVector(picture!)).toMatchObject({ raw: '/P/A.nef', rendered: '/P/A.JPG' })
	})

	it('returns no pictures for no entries', () => {
		expect(pairPictures([], DEFAULT_PAIRING_SETTINGS)).toEqual([])
	})

	it.each([
		['an extension in both lists', { rawExtensions: ['nef', 'tif'], renderedExtensions: ['jpg', 'TIF'] }, 'tif'],
		['the sidecar extension as a RAW extension', { rawExtensions: ['xmp'] }, 'xmp'],
		['the sidecar extension as a rendered extension', { renderedExtensions: ['.XMP'] }, 'xmp'],
		['an empty extension', { rawExtensions: ['nef', ' '] }, '""'],
	// spec: LISTING-002.10
	])('rejects settings with %s', (_case, override, named) => {
		const settings = { ...DEFAULT_PAIRING_SETTINGS, ...override }

		expect(() => pairPictures(entries(['/P/A.JPG']), settings)).toThrow(PairingSettingsError)
		expect(() => pairPictures(entries(['/P/A.JPG']), settings)).toThrow(named)
	})
})
