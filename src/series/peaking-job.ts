// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShareRect } from '../logic/compare-view.ts'
import type { EdgeMask } from '../logic/focus-peaking.ts'
import type { Size } from '../logic/loupe-zoom.ts'

import { drawnPart, edgeMask, peakingSkipped } from '../logic/focus-peaking.ts'
import { measureSharpness } from '../logic/sharpness.ts'

/** The decoded photos the worker keeps: the two shown (ADR 0095). */
const BITMAPS_KEPT = 2

/** A side's visible part to filter: the full image, whether it is a RAW's embedded preview, the part as shares and its displayed size in device pixels. */
export interface PeakingRequest {
	readonly id: number
	readonly url: string
	readonly embeddedPreview: boolean
	readonly part: ShareRect
	readonly display: Size
}

/** The worker's answer: the edge mask and sharpness, a skip with the preview's pixels, or the error, for the log. */
export type PeakingAnswer
	= | { readonly id: number, readonly result: 'measured', readonly mask: EdgeMask, readonly sharpness: number }
		| { readonly id: number, readonly result: 'skipped', readonly pixels: number }
		| { readonly id: number, readonly result: 'failed', readonly error: unknown }

/** A decoded photo the worker draws from and closes once it is no longer kept. */
export interface PeakingBitmap {
	readonly width: number
	readonly height: number
	close(): void
}

/** The 2D context calls the filter makes. */
export interface PeakingContext<B> {
	drawImage(image: B, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void
	getImageData(x: number, y: number, width: number, height: number): { readonly data: Uint8ClampedArray }
}

/** The worker's fetch, decoder and canvas, injected so a test needs none. */
export interface PeakingSeams<B extends PeakingBitmap> {
	readonly fetch: (url: string) => Promise<Response>
	readonly decode: (blob: Blob) => Promise<B>
	/** A 2D context of the size, or null where there is none. */
	readonly context: (width: number, height: number) => PeakingContext<B> | null
}

/** Fetches and decodes a full image. */
async function decoded<B extends PeakingBitmap>(url: string, seams: PeakingSeams<B>): Promise<B> {
	const response = await seams.fetch(url)
	if (!response.ok) {
		throw new Error(`Full image answered ${response.status}`)
	}
	return seams.decode(await response.blob())
}

/** The filter of the visible parts, keeping the last BITMAPS_KEPT decoded photos (SERIES-010.16 to SERIES-010.19). */
export function peakingJob<B extends PeakingBitmap>(seams: PeakingSeams<B>) {
	const kept = new Map<string, B>()

	/** The decoded photo of a URL, decoded once while kept, the oldest beyond BITMAPS_KEPT closed. */
	async function bitmapOf(url: string): Promise<B> {
		const bitmap = kept.get(url) ?? await decoded(url, seams)
		kept.delete(url)
		kept.set(url, bitmap)
		for (const [oldest, old] of [...kept].slice(0, -BITMAPS_KEPT)) {
			kept.delete(oldest)
			old.close()
		}
		return bitmap
	}

	/** Filters and measures one request's part. */
	async function measure(request: PeakingRequest): Promise<PeakingAnswer> {
		const bitmap = await bitmapOf(request.url)
		if (peakingSkipped(request.embeddedPreview, bitmap)) {
			return { id: request.id, result: 'skipped', pixels: bitmap.width * bitmap.height }
		}
		const part = drawnPart(request.part, bitmap, request.display)
		const context = seams.context(part.width, part.height)
		if (context === null) {
			throw new Error('No 2D canvas for focus peaking')
		}
		context.drawImage(bitmap, part.sx, part.sy, part.sw, part.sh, 0, 0, part.width, part.height)
		const pixels = context.getImageData(0, 0, part.width, part.height).data
		return { id: request.id, result: 'measured', mask: edgeMask(pixels, part.width, part.height), sharpness: measureSharpness(pixels, part.width, part.height).sharpness }
	}

	return (request: PeakingRequest): Promise<PeakingAnswer> => measure(request).catch((error: unknown) => ({ id: request.id, result: 'failed', error }))
}
