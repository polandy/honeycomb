// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'

import { pictureBytes } from './cull-session.ts'

/** How far a background delete got in one folder. */
export interface FolderRun {
	readonly folder: string
	readonly done: number
	readonly total: number
}

/** What the end card's summary says of the open folder set (BROWSE-003.21, .26). */
export interface EndFacts {
	/** The photos with a RAW member, and those of them not rejected. */
	readonly raw: { readonly stay: number, readonly total: number }
	/** Every file's bytes, sidecars included, now and once the rejected photos are gone. */
	readonly bytes: { readonly now: number, readonly after: number }
	/** The running delete of the open folders, null while none runs. */
	readonly deleting: { readonly done: number, readonly total: number } | null
	readonly kinds: { readonly pairs: number, readonly rawOnly: number, readonly renderedOnly: number }
	/** The earliest and latest capture time in seconds, null without one. */
	readonly taken: { readonly from: number, readonly to: number } | null
}

/** The kinds of open points, as the attention line names them. */
export const ATTENTION = { NOT_SAVED: 'notSaved', SAVING: 'saving', NOT_SHOWN: 'notShown', SERIES: 'series' } as const

/** One open point of the attention line, most urgent first (BROWSE-003.22). */
export type Attention =
	| { readonly kind: typeof ATTENTION.NOT_SAVED }
	| { readonly kind: typeof ATTENTION.SAVING, readonly count: number }
	| { readonly kind: typeof ATTENTION.NOT_SHOWN, readonly count: number, readonly first: number }
	| { readonly kind: typeof ATTENTION.SERIES, readonly count: number }

/** The series of the open folder set, and those of them the compare no longer offers (BROWSE-003.33). */
export interface SeriesFigures {
	readonly total: number
	readonly done: number
}

/** What the attention line reads from: the save state, the photos not shown yet and the series. */
export interface AttentionState {
	/** Whether the last answered write was taken back. */
	readonly failed: boolean
	/** The writes still open. */
	readonly pending: number
	/** The indexes of the photos not shown yet, in order. */
	readonly unshown: readonly number[]
	/** The series not done, 0 while their status is not held. */
	readonly openSeries: number
}

/** The leading and trailing slashes of a path, which the listing and the delete queue write differently. */
const SLASHES = /^\/+|\/+$/g

/** The figures of the end card's summary, one pass over the folder set's photos. */
export function endFacts(pictures: readonly Picture<ListingEntry>[], rejected: (picture: Picture<ListingEntry>) => boolean, runs: readonly FolderRun[]): EndFacts {
	let rawTotal = 0
	let rawStay = 0
	let now = 0
	let gone = 0
	let pairs = 0
	const times: number[] = []
	const folders = new Set<string>()
	for (const picture of pictures) {
		const bytes = pictureBytes(picture)
		const isRejected = rejected(picture)
		now += bytes
		gone += isRejected ? bytes : 0
		rawTotal += picture.raw === null ? 0 : 1
		rawStay += picture.raw !== null && !isRejected ? 1 : 0
		pairs += picture.raw !== null && picture.rendered !== null ? 1 : 0
		const time = (picture.rendered ?? picture.raw)?.captureTime ?? null
		if (time !== null) {
			times.push(time)
		}
		folders.add(picture.folder.replace(SLASHES, ''))
	}
	const running = runs.filter((run) => run.done < run.total && folders.has(run.folder.replace(SLASHES, '')))
	return {
		raw: { stay: rawStay, total: rawTotal },
		bytes: { now, after: now - gone },
		deleting: running.length === 0 ? null : { done: sum(running, (run) => run.done), total: sum(running, (run) => run.total) },
		kinds: { pairs, rawOnly: rawTotal - pairs, renderedOnly: pictures.length - rawTotal },
		taken: times.length === 0 ? null : { from: Math.min(...times), to: Math.max(...times) },
	}
}

/** The indexes of the photos the loupe has not shown since the folder opened (BROWSE-003.23). */
export function unshownIndexes<P>(pictures: readonly P[], shown: (picture: P) => boolean): number[] {
	return pictures.flatMap((picture, index) => (shown(picture) ? [] : [index]))
}

/** The open points, most urgent first: a failed save, open saves, photos not shown yet, series not done (BROWSE-003.22, .33). */
export function attentionOf(state: AttentionState): Attention[] {
	const points: Attention[] = []
	if (state.pending > 0) {
		points.push({ kind: ATTENTION.SAVING, count: state.pending })
	} else if (state.failed) {
		points.push({ kind: ATTENTION.NOT_SAVED })
	}
	if (state.unshown.length > 0) {
		points.push({ kind: ATTENTION.NOT_SHOWN, count: state.unshown.length, first: state.unshown[0]! })
	}
	if (state.openSeries > 0) {
		points.push({ kind: ATTENTION.SERIES, count: state.openSeries })
	}
	return points
}

/** A neighbour's name without the leading words it shares with the open folder, the last word always kept (BROWSE-003.25). */
export function neighbourName(name: string, open: string): string {
	const words = name.split(' ')
	const others = open.split(' ')
	let shared = 0
	while (shared < words.length - 1 && words[shared] === others[shared]) {
		shared++
	}
	return shared === 0 ? name : `… ${words.slice(shared).join(' ')}`
}

/** The sum of `value` over `items`. */
function sum<T>(items: readonly T[], value: (item: T) => number): number {
	return items.reduce((total, item) => total + value(item), 0)
}
