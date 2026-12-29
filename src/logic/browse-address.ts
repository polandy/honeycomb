// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from './browse-preset.ts'
import type { FolderSet } from './folder-set.ts'
import type { PictureId } from './picture-id.ts'

import { locationHash } from './cull-location.ts'
import { SEARCH_MIN_CHARS } from './search-query.ts'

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

/** What a search address names: the query and the folder of the scope *This folder*, null for the library (BROWSE-006.2). */
export interface SearchAddress {
	readonly query: string
	readonly folder: string | null
}

/** What a hash read as a Browse address is. */
export const HASH_KIND = { NONE: 'none', IGNORED: 'ignored', ADDRESS: 'address', SEARCH: 'search' } as const

/** A hash read as a Browse address: none, one that cannot be read, a folder's address or a search's. */
export type ParsedBrowseAddress
	= { readonly kind: typeof HASH_KIND.NONE }
		| { readonly kind: typeof HASH_KIND.IGNORED }
		| { readonly kind: typeof HASH_KIND.ADDRESS, readonly address: BrowseAddress }
		| { readonly kind: typeof HASH_KIND.SEARCH, readonly search: SearchAddress }

const PHOTO = /^[1-9]\d*$/

/** The parameters of a Browse address and the one value each switch takes. */
const VERSION_PARAMETER = 'v'
const SUBFOLDERS_PARAMETER = 'sub'
const VIEW_PARAMETER = 'view'
const PHOTO_PARAMETER = 'photo'
const ON = '1'

/** The path of the search address and its parameters. */
const SEARCH_PATH = '/search'
const QUERY_PARAMETER = 'q'
const SCOPE_PARAMETER = 'in'
const CULL_VIEW: PageView = 'cull'

/** The one folder of a set that a Browse address can name, null for several or with excluded subfolders. */
export function browsedFolder(set: FolderSet | null): string | null {
	return set !== null && set.paths.length === 1 && (set.excluded ?? []).length === 0 ? set.paths[0]! : null
}

/** The path without its leading slash, each segment percent-encoded. */
const encodePath = (path: string) => path.replace(/^\//, '').split('/').map(encodeURIComponent).join('/')

/** The address hash of a search's results (BROWSE-006.2). */
export function searchHash({ query, folder }: SearchAddress): string {
	const scope = folder === null ? '' : `&${SCOPE_PARAMETER}=${encodePath(folder)}`
	return `${PREFIX}${encodePath(SEARCH_PATH)}?${VERSION_PARAMETER}=${VERSION}&${QUERY_PARAMETER}=${encodeURIComponent(query)}${scope}`
}

/** The Browse address hash: each path segment percent-encoded, then the version and the set parameters. */
export function browseHash(address: BrowseAddress): string {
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
	return `${PREFIX}${encodePath(address.path)}?${parameters.join('&')}`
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

const NONE: ParsedBrowseAddress = { kind: HASH_KIND.NONE }
const IGNORED: ParsedBrowseAddress = { kind: HASH_KIND.IGNORED }

/** Reads the parameters of a search address; one without a folder it names or with too short a query is ignored. */
function parseSearch(parameters: URLSearchParams): ParsedBrowseAddress {
	const query = parameters.get(QUERY_PARAMETER)!.trim()
	const scope = parameters.get(SCOPE_PARAMETER)
	if (parameters.get(VERSION_PARAMETER) !== VERSION || query.length < SEARCH_MIN_CHARS || scope === '') {
		return IGNORED
	}
	return { kind: HASH_KIND.SEARCH, search: { query, folder: scope === null ? null : `/${scope}` } }
}

/** Reads a hash as a Browse address; one of another version or with a malformed part is ignored. */
export function parseBrowseHash(hash: string): ParsedBrowseAddress {
	if (!hash.startsWith(PREFIX)) {
		return NONE
	}
	const rest = hash.slice(PREFIX.length)
	const query = rest.indexOf('?')
	const parameters = new URLSearchParams(query < 0 ? '' : rest.slice(query + 1))
	const path = decodePath(query < 0 ? rest : rest.slice(0, query))
	// A folder may be named "search"; only a query makes it the search's address.
	if (path === SEARCH_PATH && parameters.has(QUERY_PARAMETER)) {
		return parseSearch(parameters)
	}
	const view = parameters.get(VIEW_PARAMETER)
	const photo = parameters.get(PHOTO_PARAMETER)
	const sub = parameters.get(SUBFOLDERS_PARAMETER)
	if (path === null || parameters.get(VERSION_PARAMETER) !== VERSION || (view !== null && view !== CULL_VIEW) || (photo !== null && !PHOTO.test(photo)) || (sub !== null && sub !== ON)) {
		return IGNORED
	}
	return { kind: HASH_KIND.ADDRESS, address: { path, subfolders: sub === ON, view: view === null ? 'browse' : CULL_VIEW, fileId: photo === null ? null : Number(photo) } }
}

/** Whether writing `next` over `current` adds a history entry: when another folder of *Browse* opens, a search shows its first results, or a folder opens from results that stay `aside` (BROWSE-006). */
export function addsHistoryEntry(current: string, next: string, aside = false): boolean {
	const from = parseBrowseHash(current)
	const to = parseBrowseHash(next)
	if (to.kind === HASH_KIND.SEARCH) {
		return from.kind !== HASH_KIND.SEARCH
	}
	if (from.kind === HASH_KIND.SEARCH) {
		return aside && to.kind === HASH_KIND.ADDRESS
	}
	return from.kind === HASH_KIND.ADDRESS && to.kind === HASH_KIND.ADDRESS && from.address.path !== to.address.path
}
