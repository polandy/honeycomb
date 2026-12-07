// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { MoveCandidate, PlannedPicture } from './move-plan.ts'
import type { NameTemplate } from './name-template/parse.ts'
import type { MemberFile, NameSegment, PictureFacts, RenderedFile } from './name-template/render.ts'
import type { Picture } from './pairing.ts'

import { filesOf } from './delete-summary.ts'
import { renderPicture } from './name-template/render.ts'

/** The minutes east of UTC at a file time, the offset that turns it into local time. */
export type MtimeOffset = (mtime: number) => number

/** A picture of the move dialog, its candidate, its folders below the target, its new name and path split at the job code, and whether `{number}` took its sequence. */
export interface NamedPicture {
	readonly picture: Picture<ListingEntry>
	readonly candidate: MoveCandidate
	readonly folder: string
	readonly name: readonly NameSegment[]
	readonly path: readonly NameSegment[]
	readonly numberFallback: boolean
}

const MS_PER_SECOND = 1000
/** What follows the base name in a darktable duplicate's sidecar, `_01.NEF.xmp` (`src/logic/sidecars.ts`). */
const DARKTABLE_DUPLICATE = /^(_\d+)\.(.+)$/

/** The browser's offset at the file time. */
export const browserOffset: MtimeOffset = (mtime) => -new Date(mtime * MS_PER_SECOND).getTimezoneOffset()

/** The pictures in view order, those outside the view last in their order. */
export function inViewOrder<P>(pictures: readonly P[], view: readonly P[]): P[] {
	const position = new Map(view.map((picture, index) => [picture, index]))
	const at = (picture: P) => position.get(picture) ?? view.length
	return pictures.toSorted((a, b) => at(a) - at(b))
}

/** The picture's values: times and camera of the rendered member, else of the RAW member. */
export function pictureFacts(picture: Picture<ListingEntry>, offset: MtimeOffset): PictureFacts {
	const member = (picture.rendered ?? picture.raw)!
	return { baseName: picture.baseName, captureTime: member.captureTime, mtime: member.mtime, mtimeOffsetMinutes: offset(member.mtime), make: null, model: member.camera }
}

/** Each file of the picture as the template reads it, in `filesOf` order. */
export function memberFiles(picture: Picture<ListingEntry>): MemberFile[] {
	return filesOf(picture).map(({ entry }) => {
		const slash = entry.path.lastIndexOf('/')
		const folder = entry.path.slice(0, slash)
		const subfolder = folder === picture.folder ? null : folder.slice(folder.lastIndexOf('/') + 1)
		const rest = entry.path.slice(slash + 1 + picture.baseName.length)
		const duplicate = DARKTABLE_DUPLICATE.exec(rest)
		return duplicate === null
			? { extension: rest.slice(1), subfolder }
			: { extension: duplicate[2]!, subfolder, duplicate: duplicate[1]! }
	})
}

/** Every picture with its files and where the template, the job code and its place in the move put them. */
export function nameCandidates(pictures: readonly Picture<ListingEntry>[], template: NameTemplate, jobCode: string, language: string, offset: MtimeOffset = browserOffset): NamedPicture[] {
	return pictures.map((picture, index) => {
		const { files, folder, name, path, numberFallback } = renderPicture(template, pictureFacts(picture, offset), memberFiles(picture), { jobCode, language, sequence: index + 1 })
		return { picture, candidate: { files: filesOf(picture), rendered: files }, folder, name, path, numberFallback }
	})
}

/** The files the plan sends and its pictures in conflict. */
export function moveCounts(plan: readonly PlannedPicture[]): { files: number, conflicts: number } {
	return {
		files: plan.filter((picture) => picture.sent).reduce((sum, picture) => sum + picture.files.length, 0),
		conflicts: plan.filter((picture) => picture.inConflict).length,
	}
}

/** The collision suffix the plan added to the rendered file's name, e.g. `-2`, or null. */
export function addedSuffix(rendered: RenderedFile, path: string): string | null {
	const name = path.slice(path.lastIndexOf('/') + 1, -(rendered.extension.length + 1))
	return name === rendered.name ? null : name.slice(rendered.name.length)
}
