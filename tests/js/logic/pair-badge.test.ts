// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { fileKind, hasRaw } from '../../../src/logic/pair-badge.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'

const RAW = { text: 'RAW', present: true }
const NO_RAW = { text: 'RAW', present: false }
const JPG = { text: 'JPG', present: true }
const NO_JPG = { text: 'JPG', present: false }

describe('fileKind', () => {
	it.each([
		['a JPEG and CR3 pair', ['/P/A.CR3', '/P/A.jpg'], { kind: 'pair', raw: RAW, rendered: JPG, keepRaw: false, extensions: 'JPG+CR3' }],
		['a .jpeg file as JPG', ['/P/A.nef', '/P/A.JPEG'], { kind: 'pair', raw: RAW, rendered: JPG, keepRaw: false, extensions: 'JPG+NEF' }],
		['a HEIC and DNG pair', ['/P/A.dng', '/P/A.heic'], { kind: 'pair', raw: RAW, rendered: { text: 'HEIC', present: true }, keepRaw: false, extensions: 'HEIC+DNG' }],
		['a HEIF and ARW pair', ['/P/A.arw', '/P/A.heif'], { kind: 'pair', raw: RAW, rendered: { text: 'HEIC', present: true }, keepRaw: false, extensions: 'HEIF+ARW' }],
		['a JPEG single', ['/P/A.jpg'], { kind: 'rendered-only', raw: NO_RAW, rendered: JPG, keepRaw: false, extensions: 'JPG' }],
		['a HIF single', ['/P/A.hif'], { kind: 'rendered-only', raw: NO_RAW, rendered: { text: 'HEIC', present: true }, keepRaw: false, extensions: 'HIF' }],
		['a video single as its own extension', ['/P/clip.mp4'], { kind: 'rendered-only', raw: NO_RAW, rendered: { text: 'MP4', present: true }, keepRaw: false, extensions: 'MP4' }],
		['a RAW single', ['/P/A.Arw'], { kind: 'raw-only', raw: RAW, rendered: NO_JPG, keepRaw: false, extensions: 'ARW' }],
	// spec: GRID-001.4
	])('fills the slots of %s', (_case, paths, kind) => {
		const picture = pictureOf(...paths.map((path, index) => listingEntry(index + 1, path)))

		expect(fileKind(picture, false)).toEqual(kind)
	})

	// spec: GRID-001.4
	it.each([
		['a pair', ['/P/A.CR3', '/P/A.jpg'], true],
		['a RAW single', ['/P/A.NEF'], true],
		['a JPEG single', ['/P/A.jpg'], false],
	])('marks Keep RAW on the RAW slot of %s only where a RAW is there: %s', (_case, paths, keepRaw) => {
		const picture = pictureOf(...paths.map((path, index) => listingEntry(index + 1, path)))

		expect(fileKind(picture, true).keepRaw).toBe(keepRaw)
		expect(fileKind(picture, false).keepRaw).toBe(false)
	})
})

describe('hasRaw', () => {
	// spec: GRID-001.28
	it.each([
		['no pictures', [], false],
		['rendered-only pictures', [['/P/A.jpg'], ['/P/B.heic']], false],
		['a pair', [['/P/A.jpg'], ['/P/B.jpg', '/P/B.cr3']], true],
		['a RAW single', [['/P/A.jpg'], ['/P/B.nef']], true],
	])('is %s: %s', (_case, groups, expected) => {
		const pictures = (groups as string[][]).map((paths, at) => pictureOf(...paths.map((path, index) => listingEntry(at * 10 + index + 1, path))))

		expect(hasRaw(pictures)).toBe(expected)
	})
})
