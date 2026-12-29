// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The loupe's snapshot narrowed to the pictures that still pass, keeping the shown one, with its index there. */
export function narrowSnapshot<P>(pictures: readonly P[], index: number, passes: (picture: P) => boolean): { pictures: P[], index: number } {
	const narrowed = pictures.filter((picture, at) => at === index || passes(picture))
	return { pictures: narrowed, index: Math.max(0, narrowed.indexOf(pictures[index]!)) }
}

/** Whether both lists hold the same pictures in the same order. */
export function samePictures<P>(before: readonly P[], after: readonly P[]): boolean {
	return before.length === after.length && before.every((picture, at) => picture === after[at])
}

/** The snapshot index of the narrowed list's picture at the index. */
export function snapshotIndex<P>(pictures: readonly P[], narrowed: readonly P[], index: number): number {
	return pictures.indexOf(narrowed[index]!)
}

/** The first shown picture after the series' last member in the snapshot, or null when none follows (SERIES-001.24). */
export function firstAfter<P>(pictures: readonly P[], shown: readonly P[], series: readonly P[]): P | null {
	const last = Math.max(...series.map((picture) => pictures.indexOf(picture)))
	return pictures.slice(last + 1).find((picture) => shown.includes(picture)) ?? null
}

/** Where a closed compare lands: on the active picture, or on the first shown picture after the series, else on the pick (SERIES-001.24). */
export function landingTarget<P>(pictures: readonly P[], shown: readonly P[], landing: { readonly kind: 'on', readonly picture: P } | { readonly kind: 'after', readonly series: { readonly members: readonly P[] }, readonly picked: P }): P {
	return landing.kind === 'on' ? landing.picture : firstAfter(pictures, shown, landing.series.members) ?? landing.picked
}

/** The index in `after` of the first picture of `before` from `index` on that `after` still holds, else its last one (IMMICH-002.28). */
export function keptIndex<P>(before: readonly P[], after: readonly P[], index: number): number {
	const kept = before.slice(index).find((picture) => after.includes(picture))
	return kept === undefined ? after.length - 1 : after.indexOf(kept)
}

/** The snapshot after a view switch: the new view when it shows the photo, else what of the old one the view shows, with the photo at its place (BROWSE-002.17). */
export function switchedSnapshot<T>(snapshot: readonly T[], view: readonly T[], shown: T): { pictures: readonly T[], index: number } {
	const seen = new Set(view)
	const pictures = seen.has(shown) ? view : snapshot.filter((picture) => picture === shown || seen.has(picture))
	return { pictures, index: pictures.indexOf(shown) }
}
