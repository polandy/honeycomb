// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from './browse-preset.ts'
import type { FolderSet } from './folder-set.ts'
import type { PictureId } from './picture-id.ts'

import { locationHash } from './cull-location.ts'

/** The hash prefix of a Browse address. */
const PREFIX = '#/browse/'

/** The format version of the Browse address; another one is ignored (BROWSE-006). */
const VERSION = '1'

/** What a Browse address names: one folder, its subfolders, the view and the loupe's photo. */
export interface BrowseAddress {
	readonly path: string
	readonly subfolders: boolean
	readonly view: PageView
	readonly fileId: PictureId | null
}

/** A hash read as a Browse address: none, one that cannot be read, or the address. */
export type ParsedBrowseAddress
	= { readonly kind: 'none' }
		| { readonly kind: 'ignored' }
		| { readonly kind: 'address', readonly address: BrowseAddress }

const PHOTO = /^[1-9]\d*$/

/** The parameters of a Browse address and the one value each switch takes. */
const VERSION_PARAMETER = 'v'
const SUBFOLDERS_PARAMETER = 'sub'
const VIEW_PARAMETER = 'view'
const PHOTO_PARAMETER = 'photo'
const ON = '1'
const CULL_VIEW: PageView = 'cull'

/** The one folder of a set that a Browse address can name, null for several or with excluded subfolders. */
export function browsedFolder(set: FolderSet | null): string | null {
	return set !== null && set.paths.length === 1 && (set.excluded ?? []).length === 0 ? set.paths[0]! : null
}

/** The Browse address hash: each path segment percent-encoded, then the version and the set parameters. */
export function browseHash(address: BrowseAddress): string {
	const segments = address.path.replace(/^\//, '').split('/').map(encodeURIComponent).join('/')
	const parameters = [`${VERSION_PARAMETER}=${VERSION}`]
	if (address.subfolders) {
		parameters.push(`${SUBFOLDERS_PARAMETER}=${ON}`)
	}
	if (address.view === CULL_VIEW) {
		parameters.push(`${VIEW_PARAMETER}=${CULL_VIEW}`)
	}
	if (address.fileId !== null) {
		parameters.push(`${PHOTO_PARAMETER}=${address.fileId}`)
	}
	return `${PREFIX}${segments}?${parameters.join('&')}`
}

/** The address of the page: the Browse address for one folder the tree can open, else the cull's address (BROWSE-006, DECISIONS-002.17). */
export function pageHash(set: FolderSet | null, view: PageView, fileId: PictureId | null, browsable: (path: string) => boolean = () => true): string {
	const path = browsedFolder(set)
	return path === null || !browsable(path) ? locationHash(set, fileId) : browseHash({ path, subfolders: set!.subfolders, view, fileId })
}

/** Decodes the path part, null when a segment is malformed. */
function decodePath(encoded: string): string | null {
	try {
		const path = encoded.split('/').map(decodeURIComponent).join('/')
		return path === '' ? '' : `/${path}`
	} catch {
		return null
	}
}

const NONE: ParsedBrowseAddress = { kind: 'none' }
const IGNORED: ParsedBrowseAddress = { kind: 'ignored' }

/** Reads a hash as a Browse address; one of another version or with a malformed part is ignored. */
export function parseBrowseHash(hash: string): ParsedBrowseAddress {
	if (!hash.startsWith(PREFIX)) {
		return NONE
	}
	const rest = hash.slice(PREFIX.length)
	const query = rest.indexOf('?')
	const parameters = new URLSearchParams(query < 0 ? '' : rest.slice(query + 1))
	const path = decodePath(query < 0 ? rest : rest.slice(0, query))
	const view = parameters.get(VIEW_PARAMETER)
	const photo = parameters.get(PHOTO_PARAMETER)
	const sub = parameters.get(SUBFOLDERS_PARAMETER)
	if (path === null || parameters.get(VERSION_PARAMETER) !== VERSION || (view !== null && view !== CULL_VIEW) || (photo !== null && !PHOTO.test(photo)) || (sub !== null && sub !== ON)) {
		return IGNORED
	}
	return { kind: 'address', address: { path, subfolders: sub === ON, view: view === null ? 'browse' : CULL_VIEW, fileId: photo === null ? null : Number(photo) } }
}

/** Whether writing `next` over `current` adds a history entry: only when another folder of *Browse* opens (BROWSE-006). */
export function addsHistoryEntry(current: string, next: string): boolean {
	const from = parseBrowseHash(current)
	const to = parseBrowseHash(next)
	return from.kind === 'address' && to.kind === 'address' && from.address.path !== to.address.path
}
