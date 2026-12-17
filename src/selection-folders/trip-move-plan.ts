// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MoveRequestFile } from '../logic/move-plan.ts'
import type { CopyFacts, CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { TagRun } from './selection-folders-api.ts'

import { joinPath } from '../logic/move-plan.ts'

/** One selection-only photo the move sends: all its files and where they go, and where they came from for Undo. */
export interface MovePhoto {
	readonly folderId: number
	/** The photo that carries the tag, which the report names. */
	readonly leadId: number
	readonly path: string
	readonly files: readonly MoveRequestFile[]
	readonly from: readonly string[]
}

/** One line of the confirm: a selection folder, its photos and where they go; null target waits for a choice. */
export interface MoveLine {
	readonly folderId: number
	/** The selection folder's path, which the line shows with its parent (SELFOLDERS-001.10). */
	readonly path: string
	readonly count: number
	readonly target: string | null
}

/** The move step's plan: the lines of the confirm and the photos that have a target. */
export interface MovePlan {
	readonly lines: readonly MoveLine[]
	readonly photos: readonly MovePhoto[]
	/** The photos whose folder has no target yet. */
	readonly waiting: number
}

const ROOT = '/'
const TAGGED = 'tagged'

/** The folder part of each path, as names. */
const folderNames = (path: string) => path.split(ROOT).filter((part) => part !== '').slice(0, -1)

/** The deepest folder that holds every original, as a path; null without an original or when they share only the root (SELFOLDERS-006.3). */
export function tripFolderOf(paths: readonly string[]): string | null {
	const all = paths.map(folderNames)
	const first = all[0]
	if (first === undefined) {
		return null
	}
	let depth = first.length
	for (const names of all) {
		let same = 0
		while (same < depth && names[same] === first[same]) {
			same += 1
		}
		depth = same
	}
	return depth === 0 ? null : `${ROOT}${first.slice(0, depth).join(ROOT)}`
}

/** The photo of a selection-only copy that carries its tag, as step 1 tagged it. */
const ownMember = (verdict: CopyVerdict) => verdict.facts.members.find((member) => !member.raw) ?? verdict.facts.members[0]

/** The selection-only verdicts of a folder whose tag step 1 wrote: no original, not excluded. */
function selectionOnly(preview: FolderPreview, logged: ReadonlySet<string>): readonly CopyVerdict[] {
	return preview.verdicts.filter((verdict) => {
		const own = ownMember(verdict)
		return verdict.copyClass === 'no-original' && !verdict.facts.excluded && own !== undefined && logged.has(`${preview.folder.folderId}:${own.fileId}`)
	})
}

const loggedTags = (run: TagRun | null) => new Set((run?.entries ?? []).filter((entry) => entry.action === TAGGED && entry.removedAt === null).map((entry) => `${entry.folderId}:${entry.fileId}`))

const baseName = (path: string) => path.slice(path.lastIndexOf(ROOT) + 1)

/** The ticked folders among the ones step 2 ended for. */
const offered = (folders: readonly FolderPreview[], resolved: ReadonlySet<number>) => folders.filter((preview) => preview.folder.included && resolved.has(preview.folder.folderId))

/** How many selection-only photos the folders step 2 ended for hold (SELFOLDERS-006.1). */
export function selectionOnlyCount(folders: readonly FolderPreview[], run: TagRun | null, resolved: ReadonlySet<number>): number {
	const logged = loggedTags(run)
	return offered(folders, resolved).reduce((sum, preview) => sum + selectionOnly(preview, logged).length, 0)
}

/** A file of a selection-only photo as the scan lists it. */
interface ListedFile {
	readonly fileId: number
	readonly etag?: string | undefined
	readonly path?: string | undefined
}

/** The photo with its files moved into `target`; null when a file has no etag or path, so it is not sent. */
function photoOf(preview: FolderPreview, verdict: CopyVerdict, target: string): MovePhoto | null {
	const files: readonly ListedFile[] = [...verdict.facts.members, ...(verdict.facts.sidecars ?? [])]
	const lead = ownMember(verdict)
	const sent: MoveRequestFile[] = []
	const from: string[] = []
	for (const file of files) {
		if (file.etag === undefined || file.path === undefined) {
			return null
		}
		sent.push({ fileId: file.fileId, etag: file.etag, path: joinPath(target, baseName(file.path)) })
		from.push(file.path)
	}
	return lead === undefined ? null : { folderId: preview.folder.folderId, leadId: lead.fileId, path: lead.path, files: sent, from }
}

/** The selection-only photos of the folders step 2 ended for, their target and their files; `targets` holds the folders the user chose (SELFOLDERS-006.2 to 006.4). */
export function movePlan(folders: readonly FolderPreview[], run: TagRun | null, resolved: ReadonlySet<number>, targets: ReadonlyMap<number, string> = new Map()): MovePlan {
	const logged = loggedTags(run)
	const lines: MoveLine[] = []
	const photos: MovePhoto[] = []
	for (const preview of offered(folders, resolved)) {
		const originals = [...(preview.folder.originals ?? []), ...preview.verdicts.flatMap((verdict) => (verdict.original === null ? [] : [verdict.original.path]))]
		const target = targets.get(preview.folder.folderId) ?? tripFolderOf(originals)
		const sendable = selectionOnly(preview, logged).flatMap((verdict) => photoOf(preview, verdict, target ?? ROOT) ?? [])
		if (sendable.length > 0) {
			lines.push({ folderId: preview.folder.folderId, path: preview.folder.path, count: sendable.length, target })
			photos.push(...(target === null ? [] : sendable))
		}
	}
	return { lines, photos, waiting: lines.filter((line) => line.target === null).reduce((sum, line) => sum + line.count, 0) }
}

/** The photos with the etags the latest scan lists now: the tag step wrote the sidecars after the scan read them (SELFOLDERS-006.2). */
export function withFreshEtags(photos: readonly MovePhoto[], copies: readonly CopyFacts[]): MovePhoto[] {
	const etags = new Map<number, string>()
	for (const copy of copies) {
		for (const file of [...copy.members, ...(copy.sidecars ?? [])]) {
			if (file.etag !== undefined) {
				etags.set(file.fileId, file.etag)
			}
		}
	}
	return photos.map((photo) => ({ ...photo, files: photo.files.map((file) => ({ ...file, etag: etags.get(file.fileId) ?? file.etag })) }))
}
