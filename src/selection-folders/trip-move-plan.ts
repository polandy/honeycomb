// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MoveRequestFile } from '../logic/move-plan.ts'
import type { CopyClass, CopyFacts, CopyVerdict } from './copy-class.ts'
import type { FolderPreview } from './preview-model.ts'
import type { TagRun } from './selection-folders-api.ts'

import { joinPath } from '../logic/move-plan.ts'
import { LEFT_CLASS } from './copy-class.ts'
import { logKey, openTags } from './tag-log.ts'

/** One photo the move sends: all its files and where they go, and where they came from for Undo. */
export interface MovePhoto {
	readonly folderId: number
	/** The photo that carries the tag, which the report names. */
	readonly leadId: number
	readonly path: string
	readonly files: readonly MoveRequestFile[]
	readonly from: readonly string[]
}

/** One edited or DNG only copy of the confirm, which the user can leave out (SELFOLDERS-006.12, 006.13). */
export interface MoveCopy {
	readonly leadId: number
	readonly verdict: CopyVerdict
	readonly ticked: boolean
}

/** One line of the confirm: a selection folder, its photos and where they go; null target waits for a choice. */
export interface MoveLine {
	readonly folderId: number
	/** The selection folder's path, which the line shows with its parent (SELFOLDERS-001.10). */
	readonly path: string
	/** The photos that go: those without an original and the ticked copies. */
	readonly count: number
	/** The photos that go with every copy ticked. */
	readonly most: number
	readonly target: string | null
	readonly copies: readonly MoveCopy[]
}

/** The move step's plan: the lines of the confirm and the photos that have a target. */
export interface MovePlan {
	readonly lines: readonly MoveLine[]
	readonly photos: readonly MovePhoto[]
	/** The photos whose folder has no target yet. */
	readonly waiting: number
}

/** The classes whose copies move with a tick, in the order the confirm lists them. */
export const TICKED_CLASSES = [LEFT_CLASS.EDITED, LEFT_CLASS.DNG_ONLY] as const satisfies readonly CopyClass[]

const ROOT = '/'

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

/** The photo a copy is named by: its rendered member, else its first. */
export const leadOf = (verdict: CopyVerdict) => verdict.facts.members.find((member) => !member.raw) ?? verdict.facts.members[0]

/** Whether the copy moves only with its tick. */
const isTickable = (verdict: CopyVerdict) => TICKED_CLASSES.some((copyClass) => copyClass === verdict.copyClass)

/** The photo step 1 tagged for the copy: the original of a DNG only copy, else the copy itself (SELFOLDERS-004.3). */
const taggedPhoto = (verdict: CopyVerdict) => (verdict.copyClass === LEFT_CLASS.DNG_ONLY ? verdict.original : leadOf(verdict))

/** The copies of a folder step 2 leaves that are not excluded and whose tag step 1 wrote. */
function movable(preview: FolderPreview, logged: ReadonlySet<string>): readonly CopyVerdict[] {
	return preview.verdicts.filter((verdict) => {
		const tagged = taggedPhoto(verdict)
		return (verdict.copyClass === LEFT_CLASS.NO_ORIGINAL || isTickable(verdict)) && !verdict.facts.excluded && tagged !== undefined && tagged !== null && logged.has(logKey(preview.folder.folderId, tagged.fileId))
	})
}

const baseName = (path: string) => path.slice(path.lastIndexOf(ROOT) + 1)

/** The ticked folders among the ones step 2 ended for. */
const offered = (folders: readonly FolderPreview[], resolved: ReadonlySet<number>) => folders.filter((preview) => preview.folder.included && resolved.has(preview.folder.folderId))

/** How many photos without an original, and how many edited and DNG only copies, the folders step 2 ended for offer (SELFOLDERS-006.1). */
export function offeredCounts(folders: readonly FolderPreview[], run: TagRun | null, resolved: ReadonlySet<number>): { readonly selectionOnly: number, readonly copies: number } {
	const logged = openTags(run)
	const all = offered(folders, resolved).flatMap((preview) => movable(preview, logged))
	const copies = all.filter(isTickable).length
	return { selectionOnly: all.length - copies, copies }
}

/** A file of a photo as the scan lists it. */
interface ListedFile {
	readonly fileId: number
	readonly etag?: string | undefined
	readonly path?: string | undefined
}

/** The photo with its files moved into `target`; null when a file has no etag or path, so it is not sent. */
function photoOf(preview: FolderPreview, verdict: CopyVerdict, target: string): MovePhoto | null {
	const files: readonly ListedFile[] = [...verdict.facts.members, ...(verdict.facts.sidecars ?? [])]
	const lead = leadOf(verdict)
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

/** The photos the folders step 2 ended for offer, their target and their files; `targets` holds the folders the user chose, `unticked` the copies left out (SELFOLDERS-006.2 to 006.4, 006.13). */
export function movePlan(folders: readonly FolderPreview[], run: TagRun | null, resolved: ReadonlySet<number>, targets: ReadonlyMap<number, string> = new Map(), unticked: ReadonlySet<number> = new Set()): MovePlan {
	const logged = openTags(run)
	const lines: MoveLine[] = []
	const photos: MovePhoto[] = []
	for (const preview of offered(folders, resolved)) {
		const { folderId, path } = preview.folder
		const originals = [...(preview.folder.originals ?? []), ...preview.verdicts.flatMap((verdict) => (verdict.original === null ? [] : [verdict.original.path]))]
		const target = targets.get(folderId) ?? tripFolderOf(originals)
		const sendable = movable(preview, logged).flatMap((verdict) => {
			const photo = photoOf(preview, verdict, target ?? ROOT)
			return photo === null ? [] : [{ verdict, photo, ticked: !isTickable(verdict) || !unticked.has(photo.leadId) }]
		})
		if (sendable.length > 0) {
			const going = sendable.filter((one) => one.ticked).map((one) => one.photo)
			const copies = sendable.filter((one) => isTickable(one.verdict)).map(({ verdict, photo, ticked }) => ({ leadId: photo.leadId, verdict, ticked }))
			lines.push({ folderId, path, count: going.length, most: sendable.length, target, copies })
			photos.push(...(target === null ? [] : going))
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
