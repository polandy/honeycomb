// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Measurement } from '../../../scripts/raw-measure/measured-decoder.ts'

import { describe, expect, it } from 'vitest'
import { measureDecoder } from '../../../scripts/raw-measure/measured-decoder.ts'
import { browserName, median, pageMemory, reportRow } from '../../../scripts/raw-measure/report.ts'
import { measureRuns } from '../../../scripts/raw-measure/runs.ts'
import { DecodeError } from '../../../src/raw/decoder/module.ts'
import { fakeDecoder, METADATA, mosaicOf, ScriptedWorker } from './decoder-fakes.ts'

/** A clock that gives these times in turn. */
function clockOf(...times: number[]) {
	return () => times.shift() ?? expect.unreachable('the clock was read too often')
}

describe('measureDecoder', () => {
	it('reports the decode, the time until the picture is freed and the module\'s memory', async () => {
		const reported: Measurement[] = []
		const inner = fakeDecoder()
		const decoder = measureDecoder(inner, clockOf(100, 2900, 2950), (measurement) => reported.push(measurement))

		expect(await decoder.open(Uint8Array.of(5))).toEqual({ metadata: METADATA, mosaic: mosaicOf(5) })
		expect(reported).toEqual([])
		decoder.close()

		expect(reported).toEqual([{ kind: 'measured', decodeMs: 2800, copyMs: 50, moduleBytes: inner.memory.buffer.byteLength }])
		expect(inner.closed).toBe(1)
	})

	it('reports nothing for a file the decoder refuses', async () => {
		const reported: Measurement[] = []
		const refusal = new DecodeError('damaged')
		const decoder = measureDecoder({ open: () => Promise.reject(refusal), close: () => {} }, clockOf(100), (measurement) => reported.push(measurement))

		await expect(decoder.open(new Uint8Array())).rejects.toBe(refusal)
		decoder.close()

		expect(reported).toEqual([])
	})
})

/** A worker that answers each open and sends its measurement in a later task than the picture, or in an earlier one. */
class MeasuringWorker extends ScriptedWorker {
	readonly #listeners: ((event: MessageEvent<Measurement>) => void)[] = []

	constructor(private readonly measuredFirst: boolean, private readonly code?: 'damaged') {
		super()
	}

	addEventListener(_type: 'message', listener: (event: MessageEvent<Measurement>) => void): void {
		this.#listeners.push(listener)
	}

	override postMessage(...sent: Parameters<ScriptedWorker['postMessage']>): void {
		super.postMessage(...sent)
		const run = this.posted.length
		const data: Measurement = { kind: 'measured', decodeMs: run, copyMs: 0, moduleBytes: 1 }
		const measured = () => this.#listeners.forEach((listener) => listener(new MessageEvent('message', { data })))
		const answered = () => this.code === undefined ? this.succeed(run) : this.answer({ kind: 'error', id: this.lastId, code: this.code })
		const [first, second] = this.measuredFirst ? [measured, answered] : [answered, measured]
		setImmediate(() => {
			this.answer({ kind: 'progress', id: this.lastId, phase: 'decoding' })
			first()
			setImmediate(second)
		})
	}
}

describe('measureRuns', () => {
	it.each([
		['after', false],
		['before', true],
	])('opens the file exactly three times when each measurement arrives %s its picture', async (_name, measuredFirst) => {
		const worker = new MeasuringWorker(measuredFirst)
		const story: string[] = []

		const runs = await measureRuns(new Blob(['raw']), () => worker, (text) => story.push(text))

		expect(runs.map(({ decodeMs }) => decodeMs)).toEqual([1, 2, 3])
		expect(worker.posted).toHaveLength(3)
		expect(story).toEqual(['Run 1 of 3: decoding …', 'Run 2 of 3: decoding …', 'Run 3 of 3: decoding …'])
		expect(worker.terminated).toBe(1)
	})

	it('passes a refusal on after one open and ends the worker', async () => {
		const worker = new MeasuringWorker(false, 'damaged')

		await expect(measureRuns(new Blob(['raw']), () => worker, () => {})).rejects.toMatchObject({ name: 'DecoderError', code: 'damaged' })

		expect(worker.posted).toHaveLength(1)
		expect(worker.terminated).toBe(1)
	})
})

describe('median', () => {
	it.each([
		[[3], 3],
		[[1000, 20, 300], 300],
		[[4, 1, 3, 2], 2.5],
	])('of %j is %d', (values, middle) => {
		const before = [...values]
		expect(median(values)).toBe(middle)
		expect(values).toEqual(before)
	})

	it('refuses an empty list', () => {
		expect(() => median([])).toThrow(new RangeError('no values'))
	})
})

describe('browserName', () => {
	it.each([
		['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 'Chrome 143'],
		['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36', 'Chrome 143'],
		['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36', 'Samsung Internet 29'],
		['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', 'Edge 143'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15', 'Safari 26'],
		['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1', 'Chrome on iOS 143'],
		['Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/145.0 Mobile/15E148 Safari/605.1.15', 'Firefox on iOS 145'],
		['Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', 'Firefox 145'],
		['something else', 'unknown browser'],
	])('reads %s as %s', (userAgent, name) => {
		expect(browserName(userAgent)).toBe(name)
	})
})

describe('pageMemory', () => {
	it('takes the browser\'s full measurement first', async () => {
		expect(await pageMemory({ measureUserAgentSpecificMemory: async () => ({ bytes: 250e6 }), memory: { usedJSHeapSize: 5e6 } })).toBe(250e6)
	})

	it('takes the heap size where the full measurement is refused', async () => {
		expect(await pageMemory({ measureUserAgentSpecificMemory: () => Promise.reject(new DOMException('not isolated', 'SecurityError')), memory: { usedJSHeapSize: 5e6 } })).toBe(5e6)
	})

	it('is null in a browser that reports neither', async () => {
		expect(await pageMemory({})).toBeNull()
	})
})

describe('reportRow', () => {
	const runs: Measurement[] = [
		{ kind: 'measured', decodeMs: 2801, copyMs: 41, moduleBytes: 84.4e6 },
		{ kind: 'measured', decodeMs: 4210, copyMs: 12, moduleBytes: 84.4e6 },
		{ kind: 'measured', decodeMs: 2790, copyMs: 20, moduleBytes: 84.5e6 },
	]

	it('is a row for the table in the specification, with an empty device column', () => {
		expect(reportRow({ browser: 'Chrome 143', fileName: 'DSCF0021.RAF', fileBytes: 43.1e6, runs, pageBytes: 12.34e6 }))
			.toBe('| | Chrome 143 | DSCF0021.RAF | 43.1 MB | 2.80 s | 0.02 s | 84.5 MB | 12.3 MB |')
	})

	it('says when the browser reports no page memory and keeps a pipe in a file name inside its cell', () => {
		expect(reportRow({ browser: 'Safari 26', fileName: 'a|b.RAF', fileBytes: 1e6, runs, pageBytes: null }))
			.toBe('| | Safari 26 | a\\|b.RAF | 1.0 MB | 2.80 s | 0.02 s | 84.5 MB | not reported |')
	})
})
