// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { LatestScan, TagLogEntry } from './selection-folders-api.ts'
import type { FolderKind } from './trip-tag.ts'

import { TAGGED } from './tag-actions.ts'
import { FOLDER_KINDS } from './trip-tag.ts'

/** The tag of an edited export besides the trip tag (SELFOLDERS-004). */
const DERIVATIVE_TAG = 'Derivative'

/** One picture step 1 tags, and with which tags. */
export interface TagTarget {
	readonly folderId: number
	/** A member of the picture: the one the scan names. */
	readonly fileId: number
	readonly path: string
	readonly tags: readonly string[]
}

/** The photos each line of the confirm counts (SELFOLDERS-004.4). */
export interface TagLines {
	readonly originals: number
	readonly edited: number
	readonly dngOnly: number
	readonly noOriginal: number
}

/** Which picture gets which tag, and the counts of the confirm. */
export interface TagPlan {
	readonly targets: readonly TagTarget[]
	readonly lines: TagLines
	/** The kinds of the folders with a target, selection first (SELFOLDERS-004.12). */
	readonly kinds: readonly FolderKind[]
}

type Line = keyof TagLines

/** The line a verdict counts under, and whether its copy is tagged too. */
function lineOf(verdict: CopyVerdict): { line: Line, copy: readonly string[] | null, original: boolean } {
	switch (verdict.copyClass) {
		case 'edited':
			return { line: 'edited', copy: [DERIVATIVE_TAG], original: true }
		case 'dng-only':
			return { line: 'dngOnly', copy: null, original: true }
		case 'no-original':
			return { line: 'noOriginal', copy: [], original: false }
		default:
			return { line: 'originals', copy: null, original: true }
	}
}

/** The pictures step 1 tags over the ticked folders, leaving out excluded pairs; one target per picture and folder (SELFOLDERS-004). */
export function tagPlan(folders: readonly FolderPreview[]): TagPlan {
	const targets: TagTarget[] = []
	const seen = new Set<string>()
	const kinds = new Set<FolderKind>()
	const counted: Record<Line, Set<number>> = { originals: new Set(), edited: new Set(), dngOnly: new Set(), noOriginal: new Set() }
	for (const preview of folders.filter((one) => one.folder.included)) {
		const add = (fileId: number, path: string, tags: readonly string[], line: Line) => {
			counted[line].add(fileId)
			const key = `${preview.folder.folderId}:${fileId}`
			if (!seen.has(key)) {
				seen.add(key)
				kinds.add(preview.folder.kind)
				targets.push({ folderId: preview.folder.folderId, fileId, path, tags: [preview.tag, ...tags] })
			}
		}
		for (const verdict of preview.verdicts.filter((one) => !one.facts.excluded)) {
			const { line, copy, original } = lineOf(verdict)
			if (original && verdict.original !== null) {
				add(verdict.original.fileId, verdict.original.path, [], line)
			}
			const own = verdict.facts.members.find((member) => !member.raw) ?? verdict.facts.members[0]
			if (copy !== null && own !== undefined) {
				add(own.fileId, own.path, copy, line)
			}
		}
	}
	return { targets, lines: { originals: counted.originals.size, edited: counted.edited.size, dngOnly: counted.dngOnly.size, noOriginal: counted.noOriginal.size }, kinds: FOLDER_KINDS.filter((kind) => kinds.has(kind)) }
}

/** The path of every photo file the scan knows, by file id. */
export function memberPaths(latest: LatestScan): ReadonlyMap<number, string> {
	const paths = new Map<number, string>()
	for (const copy of latest.copies) {
		for (const member of [...copy.members, ...copy.originals.flatMap((picture) => picture.members)]) {
			paths.set(member.fileId, member.path)
		}
	}
	return paths
}

/** What *Remove these tags* takes off: the tags of the open entries of the ticked folders, of any run, but none an unticked folder still holds; a file the scan no longer names has an empty path (SELFOLDERS-004.7). */
export function removalTargets(entries: readonly TagLogEntry[], paths: ReadonlyMap<number, string>, ticked: ReadonlySet<number>): readonly TagTarget[] {
	const byFile = new Map<number, { folderId: number, tags: Set<string> }>()
	const kept = new Map<number, Set<string>>()
	for (const entry of entries.filter((one) => one.action === TAGGED && one.removedAt === null)) {
		if (!ticked.has(entry.folderId)) {
			kept.set(entry.fileId, new Set([...(kept.get(entry.fileId) ?? []), ...entry.tags]))
			continue
		}
		const own = byFile.get(entry.fileId) ?? { folderId: entry.folderId, tags: new Set<string>() }
		entry.tags.forEach((tag) => own.tags.add(tag))
		byFile.set(entry.fileId, own)
	}
	return [...byFile].map(([fileId, { folderId, tags }]) => ({ folderId, fileId, path: paths.get(fileId) ?? '', tags: [...tags].filter((tag) => kept.get(fileId)?.has(tag) !== true) }))
}
