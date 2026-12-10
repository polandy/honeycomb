// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PeakingAnswer, PeakingRequest } from './peaking-job.ts'

import { peakingJob } from './peaking-job.ts'

/** The worker's global scope; the app's TypeScript knows only the DOM's. */
interface WorkerScope {
	onmessage: ((event: MessageEvent<PeakingRequest>) => void) | null
	postMessage: (answer: PeakingAnswer, transfer: Transferable[]) => void
}

/** Whether the global scope can post answers, as a worker's can. */
function isWorkerScope(global: unknown): global is WorkerScope {
	return typeof global === 'object' && global !== null && 'postMessage' in global && typeof global.postMessage === 'function'
}

const scope: unknown = self
if (!isWorkerScope(scope)) {
	throw new TypeError('The peaking worker runs only in a worker')
}

const run = peakingJob({
	fetch: (url: string) => fetch(url, { credentials: 'same-origin' }),
	decode: (blob: Blob) => createImageBitmap(blob),
	context: (width: number, height: number) => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true }),
})

scope.onmessage = ({ data }) => {
	run(data).then(
		(answer) => scope.postMessage(answer, answer.result === 'measured' ? [answer.mask.mask.buffer] : []),
		(error: unknown) => scope.postMessage({ id: data.id, result: 'failed', error }, []),
	)
}
