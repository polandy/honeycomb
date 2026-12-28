// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { FolderKind } from './trip-tag.ts'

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
