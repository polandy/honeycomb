// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InputKind } from '../../../../src/logic/edit/schema.ts'

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lookReport, runSynthetic, SYNTHETIC_PATCHES, syntheticFailures, writeSynthetic } from '../../../../scripts/edit-fit/compare.ts'
import { fixturesOf } from '../../../../scripts/edit-fit/fixtures.ts'
import { importExports, kindOf } from '../../../../scripts/edit-fit/import.ts'
import { checkLook, limitGroupOf, measured, TARGETS } from '../../../../scripts/edit-fit/look-check.ts'
import { readPng, writePng } from '../../../../scripts/edit-fit/png.ts'
import { deltaE00, perChannel, toLab, toLinear, toSrgb } from '../../../../src/logic/edit/colour.ts'
import { registry } from '../../../../src/logic/edit/registry.ts'
import { tempFolder } from './temp-folder.ts'

const RENDERED: InputKind = 'rendered'
const RUNBOOK = 'docs/dev/edit-look.md'
const TINY = { width: 24, height: 16 }
/** One row, as each column is one colour, and just wide enough to be scaled down to 512 px. */
const ONE_ROW = { width: 513, height: 1 }
const fixtures = fixturesOf(registry, RENDERED)
/** The fixtures the changed constant of the synthetic run reaches. */
const changed = fixtures.filter(({ settings }) => 'exposure' in settings.values).map(({ id }) => id)
const decode = (bytes: Uint8Array) => Promise.resolve(readPng(bytes))

/** Samples and exports of a small synthetic run, not imported yet. */
function smallRun(): { edit: string, exports: string, bringIn: () => Promise<number> } {
	const root = tempFolder()
	const { edit, exports } = writeSynthetic(root, TINY)
	return { edit, exports, bringIn: () => importExports(RENDERED, exports, edit, decode) }
}

const referenceFile = (edit: string, id: string) => join(edit, 'reference', RENDERED, `${id}.png`)

describe('the synthetic run', () => {
	it('reports 0 for the unchanged fixtures and the known difference for the changed ones', async () => {
		const root = tempFolder()
		const results = await runSynthetic(root, ONE_ROW)

		expect(readPng(readFileSync(referenceFile(join(root, 'edit'), 'exposure-low')))).toMatchObject({ width: 512, height: 1 })

		expect(results.map(({ id }) => id)).toEqual(fixtures.map(({ id }) => id))
		expect(changed).toEqual(expect.arrayContaining(['exposure-low', 'exposure-high']))
		expect(results.filter(({ mean, p95 }) => mean !== 0 || p95 !== 0).map(({ id }) => id)).toEqual(changed)
		expect(syntheticFailures(results)).toEqual([])

		// One stop down became 1.1 stops down: below the shoulder that is a plain factor in linear light, then 8 bits.
		const byHand = SYNTHETIC_PATCHES.map((patch) => {
			const encoded = (stops: number) => toSrgb(perChannel(toLinear(patch), (channel) => channel * 2 ** stops))
			const lab = (stops: number) => toLab(toLinear(perChannel(encoded(stops), (channel) => Math.round(channel * 255) / 255)))
			return deltaE00(lab(-1), lab(-1.1))
		})
		const mean = byHand.reduce((sum, value) => sum + value, 0) / byHand.length
		const low = results.find(({ id }) => id === 'exposure-low')!
		expect(mean).toBeGreaterThan(1)
		expect(low.mean).toBeGreaterThan(mean - 0.1)
		expect(low.mean).toBeLessThan(mean + 0.1)
		expect(low.p95).toBeGreaterThan(low.mean)
	})

	it('names what went wrong when the tool reports another difference', () => {
		const limit = TARGETS.basic
		const none = fixtures.map(({ id }) => ({ id, mean: 0, p95: 0, limit, ok: true }))
		const all = none.map((result) => ({ ...result, mean: 9, p95: 9 }))

		expect(syntheticFailures(none).map((line) => line.split(':')[0])).toEqual(expect.arrayContaining(changed))
		expect(syntheticFailures(all)).toEqual(expect.arrayContaining([expect.stringContaining('contrast-low'), expect.stringContaining('exposure-low')]))
	})
})

describe('measured', () => {
	it('scales the long edge to 512 px and keeps a smaller picture', () => {
		const picture = (width: number, height: number) => ({ width, height, data: new Uint8Array(width * height * 3).fill(90) })

		expect(measured(picture(12, 1024))).toEqual(picture(6, 512))
		expect(measured(picture(100, 60))).toEqual(picture(100, 60))
	})

	it('blurs a point with a radius of 2 px, evenly in each channel, and keeps its light', () => {
		const edge = 33
		const data = new Uint8Array(edge * edge * 3)
		data.set([255, 255, 255], (16 * edge + 16) * 3)
		const blurred = measured({ width: edge, height: edge, data }).data
		const at = (x: number, y: number) => blurred[(y * edge + x) * 3]!

		// A Gaussian of 2 px: 255 / (2 π 2²) in the centre, less by exp(−½) at 2 px.
		expect(at(16, 16)).toBe(10)
		expect(at(18, 16)).toBe(6)
		expect(at(16, 18)).toBe(6)
		expect(at(16, 24)).toBe(0)
	})
})

describe('kindOf', () => {
	it('is a rendered file unless the command names another kind, and refuses an unknown one', () => {
		expect(kindOf(undefined)).toBe('rendered')
		expect(kindOf('raw')).toBe('raw')
		expect(() => kindOf('film')).toThrow('--kind film is unknown')
	})
})

describe('importExports', () => {
	it('stores one reference per fixture and the limits of the kind', async () => {
		const { edit, bringIn } = smallRun()

		expect(await bringIn()).toBe(fixtures.length)
		expect(readdirSync(join(edit, 'reference', RENDERED)).filter((name) => name.endsWith('.png')).sort()).toEqual(fixtures.map(({ id }) => `${id}.png`).sort())
		expect(JSON.parse(readFileSync(join(edit, 'tolerance.json'), 'utf8'))).toEqual({ rendered: TARGETS })
	})

	it('keeps limits that are there already', async () => {
		const { edit, bringIn } = smallRun()
		const limits = { rendered: { ...TARGETS, basic: { mean: 1, p95: 2 } }, raw: TARGETS }
		writeFileSync(join(edit, 'tolerance.json'), JSON.stringify(limits))
		await bringIn()

		expect(JSON.parse(readFileSync(join(edit, 'tolerance.json'), 'utf8'))).toEqual(limits)
	})

	it.each([
		['a missing export', (exports: string) => rmSync(join(exports, 'dehaze-low.png')), ['dehaze-low', RUNBOOK]],
		['an export of another size', (exports: string) => writeFileSync(join(exports, 'dehaze-low.png'), writePng({ width: 2, height: 1, data: new Uint8Array(6) })), ['dehaze-low.png', '2 × 1', '24 × 16']],
		['a file that is not a picture', (exports: string) => writeFileSync(join(exports, 'dehaze-low.png'), 'text'), ['dehaze-low.png', 'no picture']],
		['a fixture the list does not know', (exports: string) => copyFileSync(join(exports, 'dehaze-low.png'), join(exports, 'holiday.png')), ['holiday.png', 'no fixture']],
		['two exports of one fixture', (exports: string) => copyFileSync(join(exports, 'dehaze-low.png'), join(exports, 'dehaze-low.jpg')), ['dehaze-low', 'twice']],
		['the prepared folder itself', (exports: string) => writeFileSync(join(exports, 'dehaze-low.xmp'), ''), ['dehaze-low.xmp', 'prepared']],
	])('refuses %s by name and stores nothing', async (_name, spoil, words) => {
		const { edit, exports, bringIn } = smallRun()
		spoil(exports)

		const error: unknown = await bringIn().then(() => null, (reason: unknown) => reason)

		expect(error).toBeInstanceOf(Error)
		words.forEach((word) => expect((error as Error).message).toContain(word))
		expect(existsSync(join(edit, 'reference'))).toBe(false)
		expect(existsSync(join(edit, 'tolerance.json'))).toBe(false)
	})
})

describe('checkLook', () => {
	it.each([
		['no references at all', (edit: string) => rmSync(join(edit, 'reference'), { recursive: true }), [`reference/${RENDERED}`, RUNBOOK]],
		['a missing reference', (edit: string) => rmSync(referenceFile(edit, 'dehaze-low')), ['dehaze-low.png', RUNBOOK]],
		['a missing sample', (edit: string) => rmSync(join(edit, 'reference', RENDERED, 'samples', 'haze.png')), ['haze.png', RUNBOOK]],
		['a reference of another size', (edit: string) => writeFileSync(referenceFile(edit, 'dehaze-low'), writePng({ width: 2, height: 1, data: new Uint8Array(6) })), ['dehaze-low.png', '2 × 1', '24 × 16']],
		['a file that is not a picture', (edit: string) => writeFileSync(referenceFile(edit, 'dehaze-low'), 'text'), ['dehaze-low.png', 'no PNG']],
		['a fixture the list does not know', (edit: string) => copyFileSync(referenceFile(edit, 'dehaze-low'), referenceFile(edit, 'holiday')), ['holiday.png', 'no fixture']],
		['no limits', (edit: string) => rmSync(join(edit, 'tolerance.json')), ['tolerance.json', RUNBOOK]],
		['limits without a group', (edit: string) => writeFileSync(join(edit, 'tolerance.json'), JSON.stringify({ rendered: { ...TARGETS, detail: { mean: 5 } } })), ['tolerance.json', 'detail']],
		['limits without the kind', (edit: string) => writeFileSync(join(edit, 'tolerance.json'), JSON.stringify({ raw: TARGETS })), ['tolerance.json', RENDERED]],
	])('fails for %s and names the file', async (_name, spoil, words) => {
		const { edit, bringIn } = smallRun()
		await bringIn()
		spoil(edit)

		let message = 'nothing was thrown'
		try {
			checkLook(RENDERED, edit)
		} catch (error) {
			message = (error as Error).message
		}
		words.forEach((word) => expect(message).toContain(word))
	})

	it('holds each fixture to the limits of its group', async () => {
		const { edit, bringIn } = smallRun()
		await bringIn()
		const open = { mean: 100, p95: 100 }
		writeFileSync(join(edit, 'tolerance.json'), JSON.stringify({ rendered: { basic: { mean: 0.5, p95: 100 }, regions: open, detail: open, combined: { mean: 100, p95: 0.5 } } }))
		const results = checkLook(RENDERED, edit)

		expect(results.filter(({ ok }) => !ok).map(({ id }) => id)).toEqual(changed)
		expect(results.find(({ id }) => id === 'exposure-low')?.limit).toEqual({ mean: 0.5, p95: 100 })
	})

	it.each([
		['contrast-low', 'basic'],
		['vignetteFeather-low', 'basic'],
		['grayscale', 'basic'],
		['shadows-high', 'regions'],
		['highlights-low', 'regions'],
		['texture-low', 'detail'],
		['clarity-low', 'detail'],
		['dehaze-low', 'detail'],
		['sharpening-high', 'detail'],
		['look-mono', 'combined'],
	] as const)('puts %s into the group %s', (id, group) => {
		expect(limitGroupOf(fixtures.find((fixture) => fixture.id === id)!)).toBe(group)
	})
})

describe('lookReport', () => {
	const passing = { id: 'contrast-low', mean: 1.234, p95: 4.5, limit: TARGETS.basic, ok: true }
	const MB = 1024 * 1024

	it('prints mean and 95th percentile per fixture against the limits, and the size of the references', () => {
		const { lines, ok } = lookReport([passing], 2 * MB)

		expect(lines[0]).toMatch(/^ok +contrast-low +mean +1\.23 of 3\.00 +p95 +4\.50 of 8\.00$/)
		expect(lines.at(-1)).toBe('ok   references 2.0 MB of 10 MB')
		expect(ok).toBe(true)
	})

	it('fails for one fixture above its limit', () => {
		const { lines, ok } = lookReport([passing, { ...passing, id: 'whites-low', mean: 3.5, ok: false }], MB)

		expect(lines[1]).toMatch(/^FAIL +whites-low/)
		expect(ok).toBe(false)
	})

	it('fails for references above 10 MB together', () => {
		expect(lookReport([passing], 10 * MB).ok).toBe(true)
		const { lines, ok } = lookReport([passing], 10 * MB + 1)

		expect(lines.at(-1)).toMatch(/^FAIL references/)
		expect(ok).toBe(false)
	})

	it('fails without a fixture', () => {
		expect(lookReport([], 0).ok).toBe(false)
	})
})

it('does not write into the folder of the exports', async () => {
	const { exports, bringIn } = smallRun()
	const before = readdirSync(exports).sort()
	await bringIn()

	expect(readdirSync(exports).sort()).toEqual(before)
	expect(before).toHaveLength(fixtures.length)
	mkdirSync(join(exports, 'more'))
	await expect(bringIn()).rejects.toThrow('more')
})
