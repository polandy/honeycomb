// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import FileKindChip from '../../../src/components/FileKindChip.vue'
import { fileKind } from '../../../src/logic/pair-badge.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

const MARK = TRANSLATED_MARK
const kindOf = (paths: string[], keepRaw = false) => fileKind(pictureOf(...paths.map((path, index) => listingEntry(index + 1, path))), keepRaw)
/** Each slot as its drawn text and its state classes, RAW slot first. */
const slots = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.file-kind-chip__slot').map((slot) => [slot.attributes('data-slot'), slot.classes().filter((name) => name.startsWith('file-kind-chip__slot--')).sort()])

describe('FileKindChip', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	it.each([
		['a pair', ['/A/IMG_1.CR3', '/A/IMG_1.JPG'], [['RAW', ['file-kind-chip__slot--raw']], ['JPG', ['file-kind-chip__slot--rendered']]], `${MARK}JPG+CR3 pair`],
		['a RAW only', ['/A/IMG_1.NEF'], [['RAW', ['file-kind-chip__slot--raw']], ['JPG', ['file-kind-chip__slot--missing']]], `${MARK}NEF only`],
		['a JPEG only', ['/A/IMG_1.jpeg'], [['RAW', ['file-kind-chip__slot--missing']], ['JPG', ['file-kind-chip__slot--rendered']]], `${MARK}JPG only`],
		['a HEIC pair', ['/A/IMG_1.DNG', '/A/IMG_1.HIF'], [['RAW', ['file-kind-chip__slot--raw']], ['HEIC', ['file-kind-chip__slot--rendered']]], `${MARK}HIF+DNG pair`],
	// spec: GRID-001.4
	])('fills the two slots of %s and names its real extensions in the tooltip', (_case, paths, expected, words) => {
		const wrapper = mount(FileKindChip, { props: { kind: kindOf(paths) } })

		expect(slots(wrapper)).toEqual(expected)
		expect(wrapper.attributes('data-tip')).toBe(words)
		expect(wrapper.attributes('aria-hidden')).toBe('true')
	})

	// spec: GRID-001.4
	it('turns the RAW slot of a pair marked Keep RAW honey with a check', () => {
		const wrapper = mount(FileKindChip, { props: { kind: kindOf(['/A/IMG_1.CR3', '/A/IMG_1.JPG'], true) } })

		expect(slots(wrapper)).toEqual([['RAW ✓', ['file-kind-chip__slot--keep-raw', 'file-kind-chip__slot--raw']], ['JPG', ['file-kind-chip__slot--rendered']]])
	})

	// spec: LOUPE-001.36
	it('names the kind as an image where it stands alone', () => {
		const wrapper = mount(FileKindChip, { props: { kind: kindOf(['/A/IMG_1.NEF']), labelled: true } })

		expect(wrapper.attributes('role')).toBe('img')
		expect(wrapper.attributes('aria-label')).toBe(`${MARK}NEF only`)
		expect(wrapper.attributes('aria-hidden')).toBeUndefined()
	})

	it.each([
		['a pair', ['/A/IMG_1.CR3', '/A/IMG_1.JPG'], ['raw', 'rendered']],
		['a RAW only', ['/A/IMG_1.NEF'], ['raw', 'missing']],
		['a JPEG only', ['/A/IMG_1.JPG'], ['missing', 'rendered']],
	// spec: LOUPE-001.36
	])('draws %s as two squares in the chip\'s pattern when mini', (_case, paths, squares) => {
		const wrapper = mount(FileKindChip, { props: { kind: kindOf(paths), mini: true } })

		expect(wrapper.classes()).toContain('file-kind-chip--mini')
		expect(wrapper.findAll('.file-kind-chip__slot').map((slot) => [slot.attributes('data-slot'), slot.classes().find((name) => name.startsWith('file-kind-chip__slot--'))!.replace('file-kind-chip__slot--', '')])).toEqual(squares.map((square) => ['', square]))
	})
})
