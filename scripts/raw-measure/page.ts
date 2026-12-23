// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The measuring page: decodes a picked RAF three times and shows what it cost.
/// <reference types="vite/client" />
import type { DecoderAnswer, DecoderClient, DecoderFailure } from '../../src/raw/decoder/protocol.ts'
import type { Measurement } from './measured-decoder.ts'
import type { MemorySource } from './report.ts'

import { createDecoderClient, DecoderError } from '../../src/raw/decoder/protocol.ts'
import { browserName, pageMemory, reportRow } from './report.ts'
import MeasureWorker from './worker.ts?worker&inline'

const RUNS = 3
const FAILURES: Readonly<Record<DecoderFailure, string>> = {
	'not-raw': 'This is not a RAW file. Pick a RAF.',
	'unsupported-camera': 'The decoder does not support this camera. Pick a RAF of an X-T5.',
	damaged: 'The file is damaged. Pick another one.',
	'out-of-memory': 'The browser gave the decoder too little memory. That is a result too: note it with the browser\'s name.',
	aborted: 'The measurement was stopped. Pick the file again.',
	'module-failed': 'The decoder did not start in this browser. That is a result too: note it with the browser\'s name.',
}

/** The page's element with this id. */
function element<T extends HTMLElement>(id: string, type: new () => T): T {
	const found = document.getElementById(id)
	if (!(found instanceof type)) {
		throw new TypeError(`the page has no ${type.name} #${id}`)
	}
	return found
}

// TypeScript's DOM types know neither memory interface.
const memorySource: Performance & MemorySource = performance
const picker = element('file', HTMLInputElement)
const state = element('state', HTMLElement)
const numbers = element('numbers', HTMLTextAreaElement)
const copy = element('copy', HTMLButtonElement)

/** Decodes the file `RUNS` times in one worker and gives what each run cost. */
async function measure(client: DecoderClient, runs: readonly Measurement[], file: File) {
	const { signal } = new AbortController()
	while (runs.length < RUNS) {
		const run = `Run ${runs.length + 1} of ${RUNS}`
		await client.open(await file.arrayBuffer(), { signal, onProgress: (phase) => {
			state.textContent = `${run}: ${phase} …`
		} })
	}
}

/** Measures the picked file and adds its row to the numbers. */
async function measurePicked(file: File) {
	const runs: Measurement[] = []
	const client = createDecoderClient(() => {
		const worker = new MeasureWorker()
		// The client ignores these: they carry no id.
		worker.addEventListener('message', ({ data }: MessageEvent<DecoderAnswer | Measurement>) => data.kind === 'measured' && runs.push(data))
		return worker
	})
	try {
		await measure(client, runs, file)
		const pageBytes = await pageMemory(memorySource)
		numbers.value += `${reportRow({ browser: browserName(navigator.userAgent), fileName: file.name, fileBytes: file.size, runs, pageBytes })}\n`
		state.textContent = 'Done. Pick the next file, or copy the numbers.'
		copy.disabled = false
	} finally {
		client.close()
	}
}

/** Measures what was picked and says how it ended. */
async function onPick() {
	const file = picker.files?.[0]
	if (file === undefined) {
		return
	}
	picker.disabled = true
	try {
		await measurePicked(file)
	} catch (error) {
		state.textContent = error instanceof DecoderError ? FAILURES[error.code] : 'The browser could not read the file. Pick it again.'
	} finally {
		picker.value = ''
		picker.disabled = false
	}
}

/** Copies the numbers, or selects them where the page may not copy. */
async function onCopy() {
	try {
		await navigator.clipboard.writeText(numbers.value)
		state.textContent = 'Copied.'
	} catch {
		// No clipboard on a page opened over plain http.
		numbers.select()
		state.textContent = 'This browser does not let the page copy. The numbers are selected: copy them by hand.'
	}
}

picker.addEventListener('change', () => void onPick())
copy.addEventListener('click', () => void onCopy())
