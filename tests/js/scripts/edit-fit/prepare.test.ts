// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InputKind } from '../../../../src/logic/edit/schema.ts'

import { Buffer } from 'node:buffer'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fixturesOf, SAMPLES } from '../../../../scripts/edit-fit/fixtures.ts'
import { EDIT_FIXTURES } from '../../../../scripts/edit-fit/look-check.ts'
import { prepareFolder } from '../../../../scripts/edit-fit/prepare.ts'
import { registry } from '../../../../src/logic/edit/registry.ts'
import { equalSettings } from '../../../../src/logic/edit/schema.ts'
import { sidecarEdit } from '../../../../src/logic/xmp/edit-merge.ts'
import { editProperties } from '../../../../src/logic/xmp/edit-props.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { tempFolder } from './temp-folder.ts'

const RENDERED: InputKind = 'rendered'
const SIZE = { width: 1024, height: 683 }
const MAX_EDGE = 2048
const XMP_HEAD = 'http://ns.adobe.com/xap/1.0/\0'
const fixtures = fixturesOf(registry, RENDERED)

/** Width and height from a JPEG's frame header. */
function jpegSize(jpeg: Buffer): { width: number, height: number } {
	let at = 2
	while (![0xC0, 0xC1, 0xC2].includes(jpeg[at + 1]!)) {
		at += 2 + jpeg.readUInt16BE(at + 2)
	}
	return { height: jpeg.readUInt16BE(at + 5), width: jpeg.readUInt16BE(at + 7) }
}

describe('the sample pictures', () => {
	it.each(SAMPLES)('%s is a JPEG of at most 2048 px with its licence on record', (name) => {
		const { width, height } = jpegSize(readFileSync(join(EDIT_FIXTURES, 'samples', `${name}.jpg`)))

		expect(Math.max(width, height)).toBeLessThanOrEqual(MAX_EDGE)
		expect(Math.max(width, height)).toBeGreaterThan(512)
		expect(readFileSync(join(EDIT_FIXTURES, 'samples', 'SOURCES.md'), 'utf8')).toMatch(new RegExp(`\\| \`${name}\\.jpg\` \\|.*\\| CC0 1\\.0 \\|`))
	})

	it('are four at least', () => {
		expect(SAMPLES.length).toBeGreaterThanOrEqual(4)
	})
})

describe('prepareFolder', () => {
	it('writes a copy of the sample and a sidecar per fixture, both with its settings', () => {
		const out = join(tempFolder(), 'look')
		prepareFolder(RENDERED, out)

		expect(readdirSync(out).sort()).toEqual(fixtures.flatMap(({ id }) => [`${id}.jpg`, `${id}.xmp`]).sort())
		for (const { id, sample, settings } of fixtures) {
			const sidecar = readFileSync(join(out, `${id}.xmp`))
			const packet = readXmp(sidecar)
			const read = sidecarEdit(packet, SIZE, { kind: RENDERED }, 1)
			expect(equalSettings(read.settings, settings, { kind: RENDERED }), id).toBe(true)
			expect(read.foreign, id).toEqual([])
			expect(editProperties(packet).get('crs:ProcessVersion'), id).toBe('15.4')

			const copy = readFileSync(join(out, `${id}.jpg`))
			const original = readFileSync(join(EDIT_FIXTURES, 'samples', `${sample}.jpg`))
			const start = copy.indexOf(XMP_HEAD) - 4
			const length = copy.readUInt16BE(start + 2)
			expect(copy.subarray(start, start + 2), id).toEqual(Buffer.of(0xFF, 0xE1))
			expect(copy.subarray(start + 4 + XMP_HEAD.length, start + 2 + length).equals(sidecar), id).toBe(true)
			expect(Buffer.concat([copy.subarray(0, start), copy.subarray(start + 2 + length)]).equals(original), id).toBe(true)
		}
	})

	it('refuses a folder that holds something, and leaves it as it was', () => {
		const out = tempFolder()
		writeFileSync(join(out, 'mine.txt'), 'kept')

		expect(() => prepareFolder(RENDERED, out)).toThrow(`${out} is not empty`)
		expect(readdirSync(out)).toEqual(['mine.txt'])
	})

	it('has no pictures for a RAW yet and says so, instead of copies of the JPEGs', () => {
		const out = join(tempFolder(), 'look')

		expect(() => prepareFolder('raw', out)).toThrow(/samples\/raw\/\w+\.jpg is missing/)
		expect(existsSync(out)).toBe(false)
	})

	it.each([
		['missing', undefined, 'is missing'],
		['no JPEG', 'text', 'is not a JPEG'],
	])('names a sample that is %s and writes nothing', (_name, content, reason) => {
		const root = tempFolder()
		mkdirSync(join(root, 'samples'))
		if (content !== undefined) {
			SAMPLES.forEach((name) => writeFileSync(join(root, 'samples', `${name}.jpg`), content))
		}
		const out = join(root, 'out')
		const first = join(root, 'samples', `${fixtures[0]!.sample}.jpg`)

		expect(() => prepareFolder(RENDERED, out, root)).toThrow(`${first} ${reason}`)
		expect(readdirSync(root)).toEqual(['samples'])
	})
})
