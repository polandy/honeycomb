// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Decodes the public samples in Chromium, WebKit and Firefox and compares them with the recorded results; run by check.sh.
import type { Browser, BrowserType } from '@playwright/test'
import type { AddressInfo } from 'node:net'

import { chromium, firefox, webkit } from '@playwright/test'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { isDeepStrictEqual } from 'node:util'
import { createServer } from 'vite'
import { readSample, SAMPLE_FORMS, samplePath } from '../../tests/js/raw/samples.ts'

const SAMPLE_ROUTE = '/raw-sample/'
const PAGE_ROUTE = '/raw-check'
const MODULE_PATH = '/src/raw/decoder/module.ts'
const PROTOCOL_PATH = '/src/raw/decoder/protocol.ts'
const WORKER_PATH = '/src/raw/decoder/worker-entry.ts'
const WASM_PATH = '/src/raw/decoder/libraw.wasm'
const MEGABYTE = 1e6

/** Runs inside the page: decodes one sample and returns what can be compared. */
async function decodeInPage({ modulePath, wasmPath, sampleUrl }: { modulePath: string, wasmPath: string, sampleUrl: string }) {
	const { createRawDecoder } = await import(modulePath)
	const decoder = createRawDecoder(await WebAssembly.compileStreaming(fetch(wasmPath)))
	const file = new Uint8Array(await (await fetch(sampleUrl)).arrayBuffer())
	const began = performance.now()
	const { metadata, mosaic } = await decoder.open(file)
	const milliseconds = performance.now() - began
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', mosaic))
	return {
		metadata,
		sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
		milliseconds,
		fileBytes: file.byteLength,
		moduleBytes: mosaic.buffer.byteLength,
	}
}

/** Runs inside the page: aborts one decode in the app's worker, then decodes the same sample in a new one. */
async function decodeInWorker({ protocolPath, workerPath, sampleUrl }: { protocolPath: string, workerPath: string, sampleUrl: string }) {
	const { createDecoderClient } = await import(protocolPath)
	const client = createDecoderClient(() => new Worker(workerPath, { type: 'module' }))
	const file: ArrayBuffer = await (await fetch(sampleUrl)).arrayBuffer()
	const abort = new AbortController()
	const abortWhenDecoding = (phase: string) => phase === 'decoding' && abort.abort()
	const aborted = await client.open(file.slice(), { signal: abort.signal, onProgress: abortWhenDecoding }).then(() => 'decoded', (error: { code: string }) => error.code)
	const phases: string[] = []
	const began = performance.now()
	const { metadata, mosaic } = await client.open(file, { signal: new AbortController().signal, onProgress: (phase: string) => phases.push(phase) })
	const milliseconds = performance.now() - began
	client.close()
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', mosaic))
	return {
		milliseconds,
		outcome: {
			aborted,
			phases,
			fileBytesLeft: file.byteLength,
			sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
			metadata,
		},
	}
}

/** Checks the worker with the lossless sample in one engine and prints a line. */
async function checkWorker(browser: Browser, name: string, origin: string): Promise<boolean> {
	const sample = readSample('lossless')
	const page = await browser.newPage()
	await page.goto(origin + PAGE_ROUTE)
	const { milliseconds, outcome } = await page.evaluate(decodeInWorker, { protocolPath: PROTOCOL_PATH, workerPath: WORKER_PATH, sampleUrl: `${SAMPLE_ROUTE}lossless` })
	await page.close()
	const same = isDeepStrictEqual(outcome, { aborted: 'aborted', phases: ['loading', 'decoding'], fileBytesLeft: 0, sha256: sample.mosaicSha256, metadata: sample.metadata })
	process.stdout.write(`${same ? 'ok  ' : 'FAIL'} ${name} worker, lossless after an abort: ${Math.round(milliseconds)} ms with the worker's start and the copy\n`)
	return same
}

/** Checks every sample in one engine and prints a line per sample; false when one differs. */
async function checkEngine(engine: BrowserType, origin: string): Promise<boolean> {
	const browser: Browser = await engine.launch()
	let passed = true
	try {
		for (const form of SAMPLE_FORMS) {
			const sample = readSample(form)
			// A page per sample, so one decode's memory is gone before the next.
			const page = await browser.newPage()
			await page.goto(origin + PAGE_ROUTE)
			const result = await page.evaluate(decodeInPage, { modulePath: MODULE_PATH, wasmPath: WASM_PATH, sampleUrl: SAMPLE_ROUTE + form })
			await page.close()
			const same = result.sha256 === sample.mosaicSha256 && isDeepStrictEqual(result.metadata, sample.metadata)
			passed &&= same
			const megabytes = (bytes: number) => (bytes / MEGABYTE).toFixed(1)
			process.stdout.write(`${same ? 'ok  ' : 'FAIL'} ${engine.name()} ${form}: ${Math.round(result.milliseconds)} ms, peak ${megabytes(result.fileBytes + result.moduleBytes)} MB (file ${megabytes(result.fileBytes)}, module ${megabytes(result.moduleBytes)})\n`)
		}
		passed = await checkWorker(browser, engine.name(), origin) && passed
	} finally {
		await browser.close()
	}
	return passed
}

const server = await createServer({
	configFile: false,
	root: resolve(import.meta.dirname, '../..'),
	cacheDir: join(tmpdir(), 'raw-check-vite'),
	logLevel: 'error',
	optimizeDeps: { noDiscovery: true },
	server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
	plugins: [{
		name: 'raw-check',
		configureServer({ middlewares }) {
			middlewares.use(PAGE_ROUTE, (_request, response) => {
				response.setHeader('Content-Type', 'text/html').end('<!doctype html><title>RAW check</title>')
			})
			middlewares.use(SAMPLE_ROUTE, (request, response) => {
				const form = SAMPLE_FORMS.find((name) => request.url === `/${name}`)
				if (form === undefined) {
					response.writeHead(404).end()
					return
				}
				createReadStream(samplePath(readSample(form))).pipe(response)
			})
		},
	}],
})
await server.listen()
try {
	const { port } = server.httpServer?.address() as AddressInfo
	const results = await Promise.all([chromium, webkit, firefox].map((engine) => checkEngine(engine, `http://127.0.0.1:${port}`)))
	process.exitCode = results.every(Boolean) ? 0 : 1
} finally {
	await server.close()
}
