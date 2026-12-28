// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The numbers of the measuring page as text.
import type { Measurement } from './measured-decoder.ts'

const MEGABYTE = 1e6
const SECOND = 1000
const NOT_REPORTED = 'not reported'

// The first match counts: most browsers also name the ones they descend from.
const BROWSERS: readonly (readonly [name: string, version: RegExp])[] = [
	['Edge', /\bEdgA?\/(\d+)/],
	['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
	['Opera', /\bOPR\/(\d+)/],
	['Chrome on iOS', /\bCriOS\/(\d+)/],
	['Firefox on iOS', /\bFxiOS\/(\d+)/],
	['Firefox', /\bFirefox\/(\d+)/],
	['Chrome', /Chrome\/(\d+)/],
	['Safari', /\bVersion\/(\d+)\S* .*Safari\//],
]

/** The parts of `performance` that some browsers have for memory. */
export interface MemorySource {
	readonly measureUserAgentSpecificMemory?: () => Promise<{ readonly bytes: number }>
	readonly memory?: { readonly usedJSHeapSize: number }
}

/** Everything one row states. */
export interface MeasuredFile {
	readonly browser: string
	readonly fileName: string
	readonly fileBytes: number
	readonly runs: readonly Measurement[]
	readonly pageBytes: number | null
}

/** The middle value; the mean of the two middle ones for an even count. */
export function median(values: readonly number[]): number {
	const sorted = values.toSorted((a, b) => a - b)
	const middle = sorted.slice(Math.ceil(sorted.length / 2) - 1, Math.floor(sorted.length / 2) + 1)
	if (sorted.length === 0) {
		throw new RangeError('no values')
	}
	return middle.reduce((sum, value) => sum + value, 0) / middle.length
}

/** The browser's name and main version. */
export function browserName(userAgent: string): string {
	for (const [name, version] of BROWSERS) {
		const match = version.exec(userAgent)
		if (match !== null) {
			return `${name} ${match[1]}`
		}
	}
	return 'unknown browser'
}

/** The page's memory in bytes, null in a browser that does not report it. */
export async function pageMemory(source: MemorySource): Promise<number | null> {
	try {
		const measured = await source.measureUserAgentSpecificMemory?.()
		if (measured !== undefined) {
			return measured.bytes
		}
	} catch {
		// Refused outside a cross-origin isolated page; the heap size is the next best.
	}
	return source.memory?.usedJSHeapSize ?? null
}

const megabytes = (bytes: number) => `${(bytes / MEGABYTE).toFixed(1)} MB`
const seconds = (milliseconds: number) => `${(milliseconds / SECOND).toFixed(2)} s`

/** One row for the table under "Risks" in docs/dev/specs/raw-develop.md; the device column stays empty. */
export function reportRow({ browser, fileName, fileBytes, runs, pageBytes }: MeasuredFile): string {
	const cells = [
		browser,
		fileName.replaceAll('|', String.raw`\|`),
		megabytes(fileBytes),
		seconds(median(runs.map(({ decodeMs }) => decodeMs))),
		seconds(median(runs.map(({ copyMs }) => copyMs))),
		megabytes(Math.max(...runs.map(({ moduleBytes }) => moduleBytes))),
		pageBytes === null ? NOT_REPORTED : megabytes(pageBytes),
	]
	return `| | ${cells.join(' | ')} |`
}
