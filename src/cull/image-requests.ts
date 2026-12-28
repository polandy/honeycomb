// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LoadQueue } from '../logic/load-queue.ts'
import type { CullApi } from './cull-seams.ts'

import { hashWorkerCount } from '../logic/hash-workers.ts'
import { BACKGROUND_LOADS_IN_FLIGHT, IMAGE_LOADS_IN_FLIGHT, WARM_LOADS_IN_FLIGHT } from '../logic/image-tiers.ts'
import { createLoadQueue } from '../logic/load-queue.ts'
import { decodeSource } from '../loupe/loupe-prefetch.ts'
import { logger } from '../shared/logger.ts'

/** The cull's background work that asks the server for images. */
type ImageWork = Pick<CullApi, 'hashImage' | 'measureImage' | 'warmPreviews'>

/** The page's image requests: the grid's tiles first, the hashes, measures and warm-up behind them within their share, the long warm-up within its own (GRID-001.31). */
export function imageRequests(work: ImageWork, loadImage: (url: string) => Promise<void> = decodeSource, workers: number = hashWorkerCount(navigator.hardwareConcurrency)): ImageWork & { readonly loads: LoadQueue } {
	const loads = createLoadQueue(loadImage, IMAGE_LOADS_IN_FLIGHT, { background: BACKGROUND_LOADS_IN_FLIGHT, long: WARM_LOADS_IN_FLIGHT, onError: (error) => logger.error('A tile image callback failed', { error }) })
	// As many of the cull's jobs as workers ask for an image request; a Similarity run is not counted (GRID-001.31).
	const free = createLoadQueue(loadImage, workers)
	const slot = <T>(request: () => Promise<T>) => free.background(() => loads.background(request))
	return {
		loads,
		hashImage: (member) => slot(() => work.hashImage(member)),
		measureImage: (member) => slot(() => work.measureImage(member)),
		warmPreviews: (fileIds, options) => work.warmPreviews(fileIds, { ...options, slot: (request) => loads.background(request, { long: true }) }),
	}
}
