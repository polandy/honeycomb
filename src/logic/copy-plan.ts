// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'

/** What of each photo is copied (MOVE-006). */
export const COPY_WHAT = { WHOLE: 'whole', RAW: 'raw', JPEG: 'jpeg' } as const
export type CopyWhat = (typeof COPY_WHAT)[keyof typeof COPY_WHAT]

/** The role of a file in its photo, as the server's request names it. */
export const COPY_KIND = { RAW: 'raw', RENDERED: 'rendered', SIDECAR: 'sidecar' } as const
export type CopyKind = (typeof COPY_KIND)[keyof typeof COPY_KIND]

/** What happens to a photo whose names are taken in the target. */
export const COPY_CONFLICT = { SUFFIX: 'suffix', SKIP: 'skip', REPLACE: 'replace' } as const
export type CopyConflict = (typeof COPY_CONFLICT)[keyof typeof COPY_CONFLICT]

/** One file a copy sends. */
export interface CopyFile {
	readonly entry: ListingEntry
	readonly kind: CopyKind
	readonly name: string
}

/** A photo with the files the choice copies. */
export interface PlannedCopy {
	readonly picture: Picture<ListingEntry>
	readonly files: readonly CopyFile[]
}

/** The photos a copy sends, those with no file of the choice, and the totals. */
export interface CopyPlan {
	readonly sent: readonly PlannedCopy[]
	readonly nothing: readonly Picture<ListingEntry>[]
	readonly files: number
	readonly bytes: number
}

/** One photo of the request: its files by id, ETag and kind. */
export interface CopyRequestPicture {
	readonly files: readonly { readonly fileId: number, readonly etag: string, readonly kind: CopyKind }[]
}

/** The photos from which the job strip shows the copy, fewer ask the dialog's button to wait (MOVE-006.32). */
export const COPY_BIG_JOB = 20

/** Whether a copy of this many photos runs in the strip. */
export function copyIsBig(photos: number): boolean {
	return photos >= COPY_BIG_JOB
}

const nameOf = (entry: ListingEntry) => entry.path.slice(entry.path.lastIndexOf('/') + 1)

/** The files of a photo the choice copies, the members before the sidecars. */
function filesFor(picture: Picture<ListingEntry>, what: CopyWhat): CopyFile[] {
	const file = (entry: ListingEntry, kind: CopyKind): CopyFile => ({ entry, kind, name: nameOf(entry) })
	const raw = picture.raw === null || what === COPY_WHAT.JPEG ? [] : [file(picture.raw, COPY_KIND.RAW)]
	const rendered = picture.rendered === null || what === COPY_WHAT.RAW ? [] : [file(picture.rendered, COPY_KIND.RENDERED)]
	const sidecars = what === COPY_WHAT.JPEG ? [] : picture.sidecars.map((entry) => file(entry, COPY_KIND.SIDECAR))
	return [...raw, ...rendered, ...sidecars]
}

/** Plans the copy of the photos in the choice (MOVE-006.6). */
export function planCopy(pictures: readonly Picture<ListingEntry>[], what: CopyWhat): CopyPlan {
	const sent: PlannedCopy[] = []
	const nothing: Picture<ListingEntry>[] = []
	for (const picture of pictures) {
		const files = filesFor(picture, what)
		const members = files.filter((file) => file.kind !== COPY_KIND.SIDECAR)
		if (members.length === 0) {
			nothing.push(picture)
		} else {
			sent.push({ picture, files })
		}
	}
	const all = sent.flatMap((each) => each.files)
	return { sent, nothing, files: all.length, bytes: all.reduce((sum, file) => sum + file.entry.size, 0) }
}

/** The request's photos of a plan, in its order. */
export function copyRequest(plan: CopyPlan): CopyRequestPicture[] {
	return plan.sent.map((each) => ({ files: each.files.map(({ entry, kind }) => ({ fileId: entry.fileId, etag: entry.etag, kind })) }))
}

/** The names the photo's files take with the smallest ` (n)` from 2 for which none is taken (MOVE-006.9). */
export function suffixedNames(baseName: string, names: readonly string[], taken: ReadonlySet<string>): string[] {
	const suffixed = (name: string, count: number) => {
		const cut = name.startsWith(baseName) ? baseName.length : (name.lastIndexOf('.') < 0 ? name.length : name.lastIndexOf('.'))
		return `${name.slice(0, cut)} (${count})${name.slice(cut)}`
	}
	let count = 2
	while (names.some((name) => taken.has(suffixed(name, count)))) {
		count++
	}
	return names.map((name) => suffixed(name, count))
}

/** The photos whose names the target holds, and what *Keep both* would name the first one's files. */
export function copyConflicts(plan: CopyPlan, existing: readonly string[]): { photos: PlannedCopy[], example: { from: string, to: string }[] | null } {
	const taken = new Set(existing)
	const photos = plan.sent.filter((each) => each.files.some((file) => taken.has(file.name)))
	const first = photos[0]
	if (first === undefined) {
		return { photos, example: null }
	}
	const names = first.files.map((file) => file.name)
	const renamed = suffixedNames(first.picture.baseName, names, taken)
	return { photos, example: names.map((from, index) => ({ from, to: renamed[index]! })) }
}

/** The ids of all files of a photo. */
function fileIdsOf(picture: Picture<ListingEntry>): number[] {
	return [picture.raw, picture.rendered, ...picture.sidecars].flatMap((entry) => (entry === null ? [] : [entry.fileId]))
}

/** The photos of the view that hold one of the files, for a retry of the photos that failed (MOVE-006.34). */
export function retryPictures(view: readonly Picture<ListingEntry>[], failedFileIds: ReadonlySet<number>): Picture<ListingEntry>[] {
	return view.filter((picture) => fileIdsOf(picture).some((id) => failedFileIds.has(id)))
}
