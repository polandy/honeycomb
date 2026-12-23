// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecoderAnswer, WorkerLike } from '../../src/raw/decoder/protocol.ts'
import type { Measurement } from './measured-decoder.ts'

import { createDecoderClient } from '../../src/raw/decoder/protocol.ts'

const RUNS = 3

/** The measuring worker, which sends a Measurement beside the decoder's answers. */
interface MeasuringWorker extends WorkerLike {
	addEventListener(type: 'message', listener: (event: MessageEvent<DecoderAnswer | Measurement>) => void): void
}

/** Decodes the file `RUNS` times in one worker and gives what each run cost. */
export async function measureRuns(file: Blob, startWorker: () => MeasuringWorker, onProgress: (text: string) => void): Promise<readonly Measurement[]> {
	const runs: Measurement[] = []
	let arrived = () => {}
	const client = createDecoderClient(() => {
		const worker = startWorker()
		// The client ignores these: they carry no id.
		worker.addEventListener('message', ({ data }) => {
			if (data.kind === 'measured') {
				runs.push(data)
				arrived()
			}
		})
		return worker
	})
	try {
		for (let run = 1; run <= RUNS; run++) {
			// The measurement is a message of its own, before or after the picture.
			const measured = new Promise<void>((resolve) => {
				arrived = resolve
			})
			await client.open(await file.arrayBuffer(), { signal: new AbortController().signal, onProgress: (phase) => onProgress(`Run ${run} of ${RUNS}: ${phase}\u00A0…`) })
			await measured
		}
		return runs
	} finally {
		client.close()
	}
}
