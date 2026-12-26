// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FileName } from './file-name.ts'
import type { PictureId } from './picture-id.ts'
import type { SidecarOwner } from './sidecars.ts'

import defaultExtensions from '../../lib/Domain/pairing-extensions.json' with { type: 'json' }
import { parseFileName, splitFolder } from './file-name.ts'
import { SIDECAR_EXTENSION, sidecarOwnerFinder } from './sidecars.ts'

/** The folder modes: RAW and rendered files together, or each in its own subfolder. */
export const SAME_FOLDER = 'same-folder'
export const SEPARATE_SUBFOLDERS = 'separate-subfolders'

/** Where a picture's RAW and rendered members sit (Q16). */
export type FolderMode
	= | { readonly kind: typeof SAME_FOLDER }
		| { readonly kind: typeof SEPARATE_SUBFOLDERS, readonly rawSubfolder: string, readonly renderedSubfolder: string }

/** The per-user settings pairing depends on (Q15, Q16). */
export interface PairingSettings {
	readonly rawExtensions: readonly string[]
	readonly renderedExtensions: readonly string[]
	readonly folderMode: FolderMode
}

/** The extension lists of `lib/Domain/pairing-extensions.json`, shared with PHP, and the same folder mode. */
export const DEFAULT_PAIRING_SETTINGS: PairingSettings = {
	rawExtensions: defaultExtensions.raw,
	renderedExtensions: defaultExtensions.rendered,
	folderMode: { kind: SAME_FOLDER },
}

/** The subfolder names of the same file, for a mode without names of its own. */
export const SHARED_SUBFOLDERS = { rawSubfolder: defaultExtensions.subfolders.raw, renderedSubfolder: defaultExtensions.subfolders.rendered }

/** Any listing entry; pairing reads only its path. */
export interface PairingEntry {
	readonly path: string
}

type Members<T>
	= | { readonly raw: T, readonly rendered: T }
		| { readonly raw: T, readonly rendered: null }
		| { readonly raw: null, readonly rendered: T }

/** One pair or one single with its sidecars; `ambiguous` singles share a base name (Q14). */
export type Picture<T> = Members<T> & {
	readonly folder: string
	readonly baseName: string
	readonly sidecars: readonly T[]
	readonly ambiguous: boolean
	/** The folder names its sidecars after the base name (`IMG.xmp`), not the member file (`IMG.NEF.xmp`); absent means the latter. */
	readonly sharedSidecars?: boolean
}

/** Thrown when the extension lists make a file's role undefined. */
export class PairingSettingsError extends Error {}

const RAW_ROLE = 'raw'
const RENDERED_ROLE = 'rendered'
type Role = typeof RAW_ROLE | typeof RENDERED_ROLE

/** The role a video takes in a picture: its rendered member. */
const VIDEO_ROLE: Role = RENDERED_ROLE

/** The video extensions no list claimed: each is a rendered single that never pairs, as its key is its whole name (ADR 0125). */
export const VIDEO_EXTENSIONS: readonly string[] = defaultExtensions.video

interface Member<T> {
	readonly entry: T
	readonly file: FileName
	readonly role: Role
	readonly video: boolean
}

interface Draft<T> {
	readonly members: readonly Member<T>[]
	readonly ambiguous: boolean
}

/** The picture's members, RAW first. */
export function pictureMembers<T>(picture: { readonly raw: T | null, readonly rendered: T | null }): T[] {
	return [picture.raw, picture.rendered].filter((member): member is T => member !== null)
}

/** The file ids of the picture's members, RAW first. */
export function memberIds(picture: Picture<{ readonly fileId: PictureId }>): PictureId[] {
	return pictureMembers(picture).map((member) => member.fileId)
}

/** Groups listing entries into pictures, in the order of each picture's first member. */
export function pairPictures<T extends PairingEntry>(entries: readonly T[], settings: PairingSettings): Picture<T>[] {
	const { roles, videos } = roleByExtension(settings)
	const groups = new Map<string, Member<T>[]>()
	const sidecars: { readonly entry: T, readonly file: FileName }[] = []
	for (const entry of entries) {
		const file = pairingFile(entry.path, settings.folderMode)
		const role = roles.get(file.extension)
		if (file.baseName === '') {
			continue
		} else if (role !== undefined) {
			const key = `${file.folder}/${(videos.has(file.extension) ? file.name : file.baseName).toLowerCase()}`
			groups.set(key, [...(groups.get(key) ?? []), { entry, file, role, video: videos.has(file.extension) }])
		} else if (file.extension === SIDECAR_EXTENSION) {
			sidecars.push({ entry, file })
		}
	}
	const drafts = [...groups.values()].flatMap(draftsOf)
	const sidecarsOf: T[][] = drafts.map(() => [])
	const ownerOf = sidecarOwnerFinder(drafts.map(asSidecarOwner))
	const schemes = new Map<string, { shared: number, named: number }>()
	for (const sidecar of sidecars) {
		const owner = ownerOf(sidecar.file)
		if (owner !== undefined) {
			sidecarsOf[owner]!.push(sidecar.entry)
			countScheme(schemes, drafts[owner]!, sidecar.file)
		}
	}
	return drafts.map((draft, index) => {
		const scheme = schemes.get(draft.members[0]!.file.folder)
		return picture(draft, sidecarsOf[index]!, !draft.members[0]!.video && scheme !== undefined && scheme.shared > 0 && scheme.named === 0)
	})
}

/** Counts a folder's sidecars named after a member file (`IMG.NEF.xmp`) and after the base name (`IMG.xmp`); darktable's duplicates and ambiguous singles say nothing. */
function countScheme<T>(schemes: Map<string, { shared: number, named: number }>, owner: Draft<T>, sidecar: FileName): void {
	if (owner.ambiguous) {
		return
	}
	const folder = owner.members[0]!.file.folder
	const count = schemes.get(folder) ?? { shared: 0, named: 0 }
	const base = sidecar.baseName.toLowerCase()
	if (owner.members.some((member) => member.file.name.toLowerCase() === base)) {
		count.named++
	} else if (base === owner.members[0]!.file.baseName.toLowerCase()) {
		count.shared++
	}
	schemes.set(folder, count)
}

/** One draft for a pair or a single; every member alone when a role has more than one (Q14). */
function draftsOf<T>(members: readonly Member<T>[]): Draft<T>[] {
	const count = (role: Role) => members.filter((member) => member.role === role).length
	return count(RAW_ROLE) > 1 || count(RENDERED_ROLE) > 1
		? members.map((member) => ({ members: [member], ambiguous: true }))
		: [{ members, ambiguous: false }]
}

/** The draft as the sidecar lookup sees it. */
function asSidecarOwner<T>({ members, ambiguous }: Draft<T>): SidecarOwner {
	const [first] = members
	return {
		folder: first!.file.folder,
		baseName: first!.video ? first!.file.name : first!.file.baseName,
		memberNames: members.map((member) => member.file.name),
		ambiguous,
	}
}

/** The picture of a draft, named after its RAW member when it has one. */
function picture<T>({ members, ambiguous }: Draft<T>, sidecars: readonly T[], sharedSidecars: boolean): Picture<T> {
	const raw = members.find((member) => member.role === RAW_ROLE)
	const rendered = members.find((member) => member.role === RENDERED_ROLE)
	const named = raw ?? rendered!
	const common = { folder: named.file.folder, baseName: named.file.baseName, sidecars, ambiguous, ...(sharedSidecars ? { sharedSidecars } : {}) }
	if (raw === undefined) {
		return { ...common, raw: null, rendered: rendered!.entry }
	}
	return rendered === undefined
		? { ...common, raw: raw.entry, rendered: null }
		: { ...common, raw: raw.entry, rendered: rendered.entry }
}

/** Whether a folder of this name is the RAW or the rendered subfolder, ignoring case. */
export function isPairingSubfolder(name: string, mode: FolderMode): boolean {
	return mode.kind === SEPARATE_SUBFOLDERS && [mode.rawSubfolder, mode.renderedSubfolder].some((subfolder) => subfolder.toLowerCase() === name.toLowerCase())
}

/** The folder the files of a folder pair in: the parent of a RAW or rendered subfolder. */
export function pairingFolder(folder: string, mode: FolderMode): string {
	const { parent, name } = splitFolder(folder)
	return isPairingSubfolder(name, mode) ? parent : folder
}

/** The file with its folder replaced by the folder it pairs in. */
function pairingFile(path: string, mode: FolderMode): FileName {
	const file = parseFileName(path)
	return { ...file, folder: pairingFolder(file.folder, mode) }
}

/** The lower-case base names of the RAWs among `paths` that a rendered file put at `copy` could pair with, as `RawNames.php` finds them (EDIT-008.18). */
export function rawNamesAround(paths: readonly string[], copy: string, settings: PairingSettings): ReadonlySet<string> {
	const { roles } = roleByExtension(settings)
	const { folder, extension } = pairingFile(copy, settings.folderMode)
	if (roles.get(extension) !== RENDERED_ROLE) {
		return new Set()
	}
	return new Set(paths
		.map((path) => pairingFile(path, settings.folderMode))
		.filter((file) => file.folder === folder && roles.get(file.extension) === RAW_ROLE)
		.map(({ baseName }) => baseName.toLowerCase()))
}

/** Each listed extension's role; an extension in both lists is an error. */
function roleByExtension(settings: PairingSettings): { readonly roles: Map<string, Role>, readonly videos: ReadonlySet<string> } {
	const roles = new Map<string, Role>()
	const lists: [Role, readonly string[]][] = [[RAW_ROLE, settings.rawExtensions], [RENDERED_ROLE, settings.renderedExtensions]]
	for (const [role, extensions] of lists) {
		for (const extension of extensions.map(normalizeExtension)) {
			if (roles.has(extension) && roles.get(extension) !== role) {
				throw new PairingSettingsError(`The extension "${extension}" is in both the RAW and the rendered list; keep it in one.`)
			}
			roles.set(extension, role)
		}
	}
	const videos = new Set(VIDEO_EXTENSIONS.filter((extension) => !roles.has(extension)))
	for (const extension of videos) {
		roles.set(extension, VIDEO_ROLE)
	}
	return { roles, videos }
}

/** The extension in lower case without a leading dot; refuses an empty one and `xmp`. */
function normalizeExtension(extension: string): string {
	const normalized = extension.trim().replace(/^\./, '').toLowerCase()
	if (normalized === '' || normalized === SIDECAR_EXTENSION) {
		throw new PairingSettingsError(`The extension "${normalized}" cannot mark a RAW or rendered file; remove it from the list.`)
	}
	return normalized
}
