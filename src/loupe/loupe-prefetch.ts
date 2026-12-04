// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { reactive } from 'vue'
import { prefetchOrder } from '../logic/prefetch.ts'

/** The images of one picture in the loupe, as `loupeSources` gives them. */
interface LoupeImages { readonly loupe: string, readonly full: string }

/** Decodes the image at `src` off the page; aborting `signal` stops the download. */
export async function decodeSource(src: string, signal?: AbortSignal): Promise<void> {
	const image = new Image()
	signal?.addEventListener('abort', () => {
		image.src = ''
	})
	image.src = src
	await image.decode()
}

/** Loads images once each and keeps a window of them, so paging to a neighbour shows it at once. */
export function usePrefetch(decode: (src: string, signal?: AbortSignal) => Promise<void>) {
	const loading = new Map<string, Promise<void>>()
	const aborts = new Map<string, AbortController>()
	/** The sources that have decoded. */
	const ready = reactive(new Set<string>())

	/** Loads `src`, or returns its load already under way; a failed load is tried again next time. */
	function load(src: string): Promise<void> {
		let pending = loading.get(src)
		if (pending === undefined) {
			const abort = new AbortController()
			aborts.set(src, abort)
			pending = decode(src, abort.signal).then(() => {
				if (loading.get(src) === pending) {
					ready.add(src)
				}
			}, (error: unknown) => {
				if (loading.get(src) === pending) {
					loading.delete(src)
					aborts.delete(src)
				}
				throw error
			})
			loading.set(src, pending)
		}
		return pending
	}

	/** Loads `sources` in order and forgets every source outside them and `keep`, cancelling its load. */
	function prefetch(sources: readonly string[], keep: readonly string[]) {
		const window = new Set([...sources, ...keep])
		for (const src of [...loading.keys()].filter((src) => !window.has(src))) {
			aborts.get(src)?.abort()
			aborts.delete(src)
			loading.delete(src)
			ready.delete(src)
		}
		for (const src of sources) {
			load(src).catch(() => undefined)
		}
	}

	/** Loads the loupe image at `index` of `count` and its neighbours' (LOUPE-001.12), keeping its full image. */
	function prefetchAround(index: number, count: number, imagesAt: (index: number) => LoupeImages) {
		const shown = imagesAt(index)
		prefetch([shown.loupe, ...prefetchOrder(index, count).map((each) => imagesAt(each).loupe)], [shown.full])
	}

	return { ready, load, prefetch, prefetchAround }
}
