// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Turns the exported pictures into the stored references (docs/dev/edit-look.md).
import type { InputKind } from '../../src/logic/edit/schema.ts'
import type { Rgb8 } from './png.ts'

import { Buffer } from 'node:buffer'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, parse } from 'node:path'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { registry } from '../../src/logic/edit/registry.ts'
import { RAW } from '../../src/logic/edit/schema.ts'
import { fixturesOf } from './fixtures.ts'
import { EDIT_FIXTURES, LookError, measured, PNG, readTolerance, referenceFolder, RUNBOOK, sampleFolder, samplePixels, sizeText, TARGETS, toleranceFile } from './look-check.ts'
import { writePng } from './png.ts'

/** Turns the bytes of a picture file into its pixels; it rejects for a file that is no picture. */
export type Decode = (bytes: Uint8Array) => Promise<Rgb8>

const PICTURE_PATTERN = /\.(jpe?g|png)$/i
const SIDECAR_PATTERN = /\.xmp$/i
const RGBA = 4

/** The input kind named on the command line; a rendered file without one. */
export function kindOf(text: string = 'rendered'): InputKind {
	if (text !== 'rendered' && text !== RAW) {
		throw new LookError(`--kind ${text} is unknown; it is rendered or ${RAW}`)
	}
	return text
}

/** Runs a command of these scripts: exit code 0 when it passes, else 1; a wrong file is a message without a stack. */
export async function runCommand(work: () => boolean | Promise<boolean>): Promise<void> {
	try {
		process.exitCode = await work() ? 0 : 1
	} catch (error) {
		if (!(error instanceof LookError)) {
			throw error
		}
		const cause = error.cause instanceof Error ? ` (${error.cause.message})` : ''
		process.stderr.write(`${error.message}${cause}\n`)
		process.exitCode = 1
	}
}

/** The one picture file per name in a folder; any other entry is an error that names it. */
function picturesIn(folder: string, known: ReadonlySet<string>): ReadonlyMap<string, string> {
	const found = new Map<string, string>()
	for (const file of readdirSync(folder)) {
		const path = join(folder, file)
		const { name } = parse(file)
		if (SIDECAR_PATTERN.test(file)) {
			throw new LookError(`${path} is a sidecar: this is the prepared folder, not the folder of the exports`)
		}
		if (!PICTURE_PATTERN.test(file) || !known.has(name)) {
			throw new LookError(`${path} belongs to no fixture`)
		}
		if (found.has(name)) {
			throw new LookError(`${path}: ${name} is there twice`)
		}
		found.set(name, path)
	}
	return found
}

/** The pixels of a picture file; a file that cannot be decoded is named. */
async function decodeFile(path: string, decode: Decode): Promise<Rgb8> {
	try {
		return await decode(readFileSync(path))
	} catch (error) {
		throw new LookError(`${path} is no picture that can be read`, { cause: error })
	}
}

/** The pixels of the samples the fixtures use. */
async function decodeSamples<Name extends string>(samples: string, names: ReadonlySet<Name>, decode: Decode): Promise<ReadonlyMap<Name, Rgb8>> {
	const files = readdirSync(samples)
	const pixels = new Map<Name, Rgb8>()
	for (const name of names) {
		const file = files.find((entry) => PICTURE_PATTERN.test(entry) && parse(entry).name === name)
		if (file === undefined) {
			throw new LookError(`${join(samples, name)} is missing`)
		}
		pixels.set(name, await decodeFile(join(samples, file), decode))
	}
	return pixels
}

/** Stores every export as a reference below the folder and returns their number; nothing is written unless all are right. */
export async function importExports(kind: InputKind, exports: string, folder: string, decode: Decode): Promise<number> {
	const fixtures = fixturesOf(registry, kind)
	const files = picturesIn(exports, new Set(fixtures.map(({ id }) => id)))
	const missing = fixtures.filter(({ id }) => !files.has(id)).map(({ id }) => id)
	if (missing.length > 0) {
		throw new LookError(`${exports} has no export of ${missing.join(', ')}. See ${RUNBOOK}.`)
	}
	const samples = await decodeSamples(sampleFolder(folder, kind), new Set(fixtures.map(({ sample }) => sample)), decode)
	const pictures = new Map<string, Uint8Array>()
	for (const [sample, picture] of samples) {
		pictures.set(samplePixels(folder, kind, sample), writePng(picture))
	}
	for (const { id, sample } of fixtures) {
		const path = files.get(id)!
		const picture = await decodeFile(path, decode)
		const original = samples.get(sample)!
		if (sizeText(picture) !== sizeText(original)) {
			throw new LookError(`${path} is ${sizeText(picture)}, its sample ${sizeText(original)}; export at full size`)
		}
		pictures.set(join(referenceFolder(folder, kind), `${id}${PNG}`), writePng(measured(picture)))
	}
	const tolerance = readTolerance(folder) ?? {}

	for (const [path, png] of pictures) {
		mkdirSync(dirname(path), { recursive: true })
		writeFileSync(path, png)
	}
	if (!(kind in tolerance)) {
		writeFileSync(toleranceFile(folder), `${JSON.stringify({ ...tolerance, [kind]: TARGETS }, null, '\t')}\n`)
	}
	return fixtures.length
}

/** Runs work with a decoder in the pinned Playwright Chromium, which reads every JPEG and PNG as sRGB. */
async function withChromium<Result>(work: (decode: Decode) => Promise<Result>): Promise<Result> {
	const { chromium } = await import('@playwright/test')
	const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] })
	try {
		const page = await browser.newPage()
		return await work(async (bytes) => {
			const { width, height, rgba } = await page.evaluate(async (base64) => {
				const file = await fetch(`data:application/octet-stream;base64,${base64}`)
				const bitmap = await createImageBitmap(await file.blob())
				const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
				const context = canvas.getContext('2d')!
				context.drawImage(bitmap, 0, 0)
				const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
				const parts = Array.from({ length: Math.ceil(data.length / 0x8000) }, (_, part) => (
					String.fromCharCode(...data.subarray(part * 0x8000, (part + 1) * 0x8000))
				))
				return { width: bitmap.width, height: bitmap.height, rgba: btoa(parts.join('')) }
			}, Buffer.from(bytes).toString('base64'))
			return { width, height, data: Buffer.from(rgba, 'base64').filter((_, index) => index % RGBA !== RGBA - 1) }
		})
	} finally {
		await browser.close()
	}
}

if (process.argv[1] === import.meta.filename) {
	const { values, positionals } = parseArgs({ options: { kind: { type: 'string' } }, allowPositionals: true })
	const [exports] = positionals
	if (exports === undefined) {
		process.stderr.write('Usage: node scripts/edit-fit/import.ts [--kind rendered] <folder of the exports>\n')
		process.exit(2)
	}
	await runCommand(async () => {
		const kind = kindOf(values.kind)
		const count = await withChromium((decode) => importExports(kind, exports, EDIT_FIXTURES, decode))
		process.stdout.write(`${referenceFolder(EDIT_FIXTURES, kind)}: ${count} references\n`)
		return true
	})
}
