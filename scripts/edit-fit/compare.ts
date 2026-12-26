import type { InputKind, Rgb } from '../../src/logic/edit/schema.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Prints how close the reference renderer is to the stored references; --synthetic proves the tool itself (docs/dev/edit-look.md).
import type { Size } from '../../src/logic/loupe-zoom.ts'
import type { LookResult } from './look-check.ts'
import type { Rgb8 } from './png.ts'

import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { renderReference } from '../../src/logic/edit/reference.ts'
import { createRegistry, registry } from '../../src/logic/edit/registry.ts'
import { EXPOSURE_ID } from '../../src/logic/edit/schema.ts'
import { fixturesOf, SAMPLES } from './fixtures.ts'
import { importExports, kindOf, runCommand } from './import.ts'
import { checkLook, EDIT_FIXTURES, MAX_VALUE, PNG, referenceFolder, sampleFolder, toGrid, toRgb8 } from './look-check.ts'
import { CHANNELS, readPng, writePng } from './png.ts'

const SYNTHETIC_KIND: InputKind = 'rendered'
/** Wide enough to be scaled down, low enough to be quick. */
const SYNTHETIC_SIZE: Size = { width: 528, height: 2 }
/** The colours of the synthetic sample, side by side: greys from dark to bright, then dull and vivid ones. */
export const SYNTHETIC_PATCHES: readonly Rgb[] = [
	[0.2, 0.2, 0.2],
	[0.45, 0.45, 0.45],
	[0.7, 0.7, 0.7],
	[0.55, 0.45, 0.4],
	[0.3, 0.4, 0.5],
	[0.7, 0.3, 0.2],
	[0.2, 0.6, 0.3],
	[0.25, 0.3, 0.7],
]
/** What the changed constant multiplies the stops of Exposure by in the synthetic exports. */
const CHANGED_STOPS = 1.1
/** The difference that change makes to one stop down, and how exactly it is met. */
const EXPECTED_ID = `${EXPOSURE_ID}-low`
const EXPECTED_MEAN = 1.091
const EXPECTED_WITHIN = 0.005

const MEGABYTE = 1024 * 1024
/** What the references of an input kind may take together. */
const MAX_MEGABYTES = 10
const DIGITS = 2

/** The synthetic sample, patch beside patch. */
function syntheticSample({ width, height }: Size): Rgb8 {
	const data = Uint8Array.from({ length: width * height * CHANNELS }, (_, index) => {
		const column = Math.floor(index / CHANNELS) % width
		return Math.round(SYNTHETIC_PATCHES[Math.floor(column * SYNTHETIC_PATCHES.length / width)]![index % CHANNELS]! * MAX_VALUE)
	})
	return { width, height, data }
}

/** Writes samples made in code, and their exports by a renderer with one constant changed. */
export function writeSynthetic(root: string, size: Size = SYNTHETIC_SIZE): { readonly edit: string, readonly exports: string } {
	const edit = join(root, 'edit')
	const exports = join(root, 'exports')
	const picture = syntheticSample(size)
	const changed = createRegistry(registry.ordered().map((stage) => stage.id !== EXPOSURE_ID
		? stage
		: { ...stage, reference: (rgb, values, ctx) => stage.reference(rgb, { ...values, [EXPOSURE_ID]: (values[EXPOSURE_ID] ?? 0) * CHANGED_STOPS }, ctx) }))
	const samples = sampleFolder(edit, SYNTHETIC_KIND)
	mkdirSync(samples, { recursive: true })
	mkdirSync(exports)
	SAMPLES.forEach((name) => writeFileSync(join(samples, `${name}${PNG}`), writePng(picture)))
	for (const { id, settings } of fixturesOf(registry, SYNTHETIC_KIND)) {
		writeFileSync(join(exports, `${id}${PNG}`), writePng(toRgb8(renderReference(toGrid(picture, SYNTHETIC_KIND), settings, undefined, changed))))
	}
	return { edit, exports }
}

/** Imports the synthetic exports and compares them, in an empty folder and without a browser. */
export async function runSynthetic(root: string, size: Size = SYNTHETIC_SIZE): Promise<readonly LookResult[]> {
	const { edit, exports } = writeSynthetic(root, size)
	await importExports(SYNTHETIC_KIND, exports, edit, (bytes) => Promise.resolve(readPng(bytes)))
	return checkLook(SYNTHETIC_KIND, edit)
}

/** What the synthetic run should have reported and did not, one line per fixture. */
export function syntheticFailures(results: readonly LookResult[]): readonly string[] {
	const usesChange = new Set(fixturesOf(registry, SYNTHETIC_KIND).filter(({ settings }) => EXPOSURE_ID in settings.values).map(({ id }) => id))
	return results.flatMap(({ id, mean, p95 }) => {
		if (id === EXPECTED_ID && Math.abs(mean - EXPECTED_MEAN) > EXPECTED_WITHIN) {
			return [`${id}: mean ${mean}, expected ${EXPECTED_MEAN}`]
		}
		if (usesChange.has(id)) {
			return mean > 0 ? [] : [`${id}: no difference, although its export was changed`]
		}
		return mean === 0 && p95 === 0 ? [] : [`${id}: mean ${mean}, p95 ${p95}, expected 0`]
	})
}

/** One line per fixture and one for the size of the references, and whether all pass. */
export function lookReport(results: readonly LookResult[], bytes: number): { readonly lines: readonly string[], readonly ok: boolean } {
	const mark = (ok: boolean) => ok ? 'ok  ' : 'FAIL'
	const longest = Math.max(0, ...results.map(({ id }) => id.length))
	const value = (reached: number, limit: number) => `${reached.toFixed(DIGITS).padStart(6)} of ${limit.toFixed(DIGITS)}`
	const isSmall = bytes <= MAX_MEGABYTES * MEGABYTE
	return {
		lines: [
			...results.map(({ id, mean, p95, limit, ok }) => `${mark(ok)} ${id.padEnd(longest)}  mean ${value(mean, limit.mean)}  p95 ${value(p95, limit.p95)}`),
			`${mark(isSmall)} references ${(bytes / MEGABYTE).toFixed(1)} MB of ${MAX_MEGABYTES} MB`,
		],
		ok: isSmall && results.length > 0 && results.every(({ ok }) => ok),
	}
}

/** The bytes of the references of a kind together, with the pixels of their samples. */
function referenceBytes(kind: InputKind, folder: string): number {
	return readdirSync(referenceFolder(folder, kind), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.reduce((sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size, 0)
}

/** Runs the synthetic comparison in a temporary folder and prints it; whether the tool measures right. */
async function printSynthetic(): Promise<boolean> {
	const root = mkdtempSync(join(tmpdir(), 'honeycomb-look-'))
	try {
		const results = await runSynthetic(root)
		const failures = syntheticFailures(results)
		const { lines } = lookReport(results, referenceBytes(SYNTHETIC_KIND, join(root, 'edit')))
		process.stdout.write(`${[...lines, ...failures.map((failure) => `FAIL ${failure}`)].join('\n')}\n`)
		return failures.length === 0
	} finally {
		rmSync(root, { recursive: true })
	}
}

/** Prints the comparison with the stored references; whether every fixture is within its limits. */
function printLook(kind: InputKind): boolean {
	const { lines, ok } = lookReport(checkLook(kind, EDIT_FIXTURES), referenceBytes(kind, EDIT_FIXTURES))
	process.stdout.write(`${lines.join('\n')}\n`)
	return ok
}

if (process.argv[1] === import.meta.filename) {
	const { values } = parseArgs({ options: { kind: { type: 'string' }, synthetic: { type: 'boolean' } } })
	await runCommand(() => values.synthetic === true ? printSynthetic() : printLook(kindOf(values.kind)))
}
