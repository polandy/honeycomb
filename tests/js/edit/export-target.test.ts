// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { isListedFolder } from '../../../src/edit/export-target.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

const picturesIn = (...folders: string[]) => folders.map((folder, id) => pictureOf(listingEntry(id + 1, `${folder}/IMG_${id}.JPG`)))

describe('whether the listing on the screen shows a file in the folder', () => {
	// spec: EDIT-008.11
	it.each([
		['the folder of the only pictures', ['/A/B', '/A/B'], '/A/B', true],
		['a folder below it', ['/A/B'], '/A/B/C', false],
		['another folder', ['/A/B'], '/A/X', false],
		['the root with pictures of the root', [''], '/', true],
		['one of several folders', ['/A/B', '/A/C'], '/A/C', true],
		['a folder beside several', ['/A/B', '/A/C'], '/A/D', true],
		['a folder whose name only starts the same', ['/A/B', '/A/C'], '/AB', false],
		['several folders one inside the other', ['/A', '/A/C'], '/A/D', true],
		['a folder outside them', ['/A/B', '/A/C'], '/X', false],
		['no pictures', [], '/A', false],
	])('%s', (_what, folders, folder, listed) => {
		expect(isListedFolder(picturesIn(...folders), folder)).toBe(listed)
	})
})
