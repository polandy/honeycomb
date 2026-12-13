// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { FlagButtonsLayout } from './loupe-bar.ts'
import type { SwipeSetting } from './loupe-gesture.ts'
import type { FolderMode, PairingSettings } from './pairing.ts'

import { addPriorityFolder } from './duplicate-folders.ts'
import { parseJobCodes } from './job-codes.ts'
import { addLibraryRoot } from './library-roots.ts'
import { FLAG_BUTTONS_LAYOUTS } from './loupe-bar.ts'
import { DEFAULT_SWIPES } from './loupe-gesture.ts'
import { parseNameTemplate } from './name-template/parse.ts'
import { DEFAULT_NAME_TEMPLATE } from './name-template/presets.ts'
import { DEFAULT_PAIRING_SETTINGS } from './pairing.ts'
import { SIDECAR_EXTENSION } from './sidecars.ts'

/** The per-user settings (`docs/dev/plan.md` M4 item 4, ADR 0014). */
export interface Settings extends PairingSettings {
	readonly showSingles: boolean
	readonly swipes: SwipeSetting
	readonly autoAdvance: boolean
	readonly flagButtonsShown: boolean
	/** The loupe's controls in the Cull view (SETTINGS-001.40). */
	readonly flagButtons: FlagButtonsLayout
	/** Whether the loupe's bar and edge controls are mirrored for the left hand (SETTINGS-001.41). */
	readonly mirrorControls: boolean
	readonly filmstripPinned: boolean
	readonly ratingRowPinned: boolean
	readonly viKeys: boolean
	readonly showFileNames: boolean
	readonly moveFavourites: readonly string[]
	readonly moveRecent: readonly string[]
	readonly moveTemplate: string
	/** The job codes of the last moves, the last first (MOVE-005.8). */
	readonly moveJobCodes: readonly string[]
	/** Whether honeycomb counts the daily statistics (STATS-001.2). */
	readonly keepStatistics: boolean
	/** The folders *Folders* lists and counts below, paths from the home folder (FOLDERS-004). */
	readonly libraryRoots: readonly string[]
	/** The folders whose copies the duplicates keep first, the first before the rest (SETTINGS-001.42). */
	readonly duplicateFolders: readonly string[]
	/** Whether a start without a folder set opens Immich instead of the folder picker (IMMICH-001.23). */
	readonly immichOnly: boolean
	/** Whether a flag or Keep RAW step is written through to the XMP sidecars and synced on a visit (ADR 0056). */
	readonly writeFlagsToXmp: boolean
	/** Whether a row of *Folders* covers its whole subtree (FOLDERS-009.5). */
	readonly foldersIncludeSubfolders: boolean
	/** Whether *All* of *Folders* hides the done rows (FOLDERS-002). */
	readonly foldersHideDone: boolean
	/** Whether the two-photo compare starts in winner mode (SERIES-010.7). */
	readonly compareWinnerMode: boolean
}

/** The settings lists stored and saved each on its own, so another tab's save of the rest keeps them (ADR 0051). */
const SETTINGS_LISTS = ['moveRecent', 'moveFavourites', 'moveJobCodes', 'libraryRoots', 'duplicateFolders'] as const

/** One of the settings lists stored on their own. */
export type SettingsList = typeof SETTINGS_LISTS[number]

/** The format of the stored settings object; one without a version is read as this one (SETTINGS-001.33). */
export const SETTINGS_VERSION = 1

/** The settings object as saved: versioned, without the lists. */
export type StoredSettings = Omit<Settings, SettingsList> & { readonly version: typeof SETTINGS_VERSION }

/** One of the two extension lists. */
export type ExtensionList = 'rawExtensions' | 'renderedExtensions'

/** Why an extension is not added. */
export type ExtensionRefusal = 'empty' | 'sidecar' | 'invalid' | 'in-this-list' | 'in-other-list'

/** The subfolder names a switch to separate subfolders starts with, as in the mockup. */
export const DEFAULT_SUBFOLDERS = { rawSubfolder: 'RAW', renderedSubfolder: 'JPG' } as const

/** What a user without stored settings gets. */
export const DEFAULT_SETTINGS: Settings = {
	...DEFAULT_PAIRING_SETTINGS,
	showSingles: true,
	swipes: DEFAULT_SWIPES,
	autoAdvance: true,
	flagButtonsShown: true,
	flagButtons: 'rejectNext',
	mirrorControls: false,
	filmstripPinned: false,
	ratingRowPinned: false,
	viKeys: false,
	showFileNames: false,
	moveFavourites: [],
	moveRecent: [],
	moveTemplate: DEFAULT_NAME_TEMPLATE,
	moveJobCodes: [],
	keepStatistics: true,
	libraryRoots: [],
	duplicateFolders: [],
	immichOnly: false,
	writeFlagsToXmp: true,
	foldersIncludeSubfolders: true,
	foldersHideDone: false,
	compareWinnerMode: false,
}

const OTHER_LIST: Record<ExtensionList, ExtensionList> = { rawExtensions: 'renderedExtensions', renderedExtensions: 'rawExtensions' }
const SWIPE_FLAGS: readonly (Flag | null)[] = ['picked', 'rejected', null]

/** The settings as stored, each missing or invalid field at its default; pairing never fails on them. */
export function parseSettings(value: unknown): Settings {
	const stored: Record<string, unknown> = isObject(value) ? value : {}
	const boolean = (key: 'showSingles' | 'autoAdvance' | 'flagButtonsShown' | 'mirrorControls' | 'filmstripPinned' | 'ratingRowPinned' | 'viKeys' | 'showFileNames' | 'keepStatistics' | 'immichOnly' | 'writeFlagsToXmp' | 'foldersIncludeSubfolders' | 'foldersHideDone' | 'compareWinnerMode') => (typeof stored[key] === 'boolean' ? stored[key] : DEFAULT_SETTINGS[key])
	return {
		...extensionLists(stored.rawExtensions, stored.renderedExtensions),
		folderMode: parseFolderMode(stored.folderMode),
		showSingles: boolean('showSingles'),
		swipes: parseSwipes(stored.swipes),
		autoAdvance: boolean('autoAdvance'),
		flagButtonsShown: boolean('flagButtonsShown'),
		mirrorControls: boolean('mirrorControls'),
		flagButtons: FLAG_BUTTONS_LAYOUTS.find((layout) => layout === stored.flagButtons) ?? DEFAULT_SETTINGS.flagButtons,
		filmstripPinned: boolean('filmstripPinned'),
		ratingRowPinned: boolean('ratingRowPinned'),
		viKeys: boolean('viKeys'),
		showFileNames: boolean('showFileNames'),
		moveFavourites: parsePaths(stored.moveFavourites),
		moveRecent: parsePaths(stored.moveRecent),
		moveTemplate: typeof stored.moveTemplate === 'string' && parseNameTemplate(stored.moveTemplate).ok ? stored.moveTemplate : DEFAULT_NAME_TEMPLATE,
		moveJobCodes: parseJobCodes(stored.moveJobCodes),
		keepStatistics: boolean('keepStatistics'),
		libraryRoots: parseLibraryRoots(stored.libraryRoots),
		duplicateFolders: parseDuplicateFolders(stored.duplicateFolders),
		immichOnly: boolean('immichOnly'),
		writeFlagsToXmp: boolean('writeFlagsToXmp'),
		foldersIncludeSubfolders: boolean('foldersIncludeSubfolders'),
		foldersHideDone: boolean('foldersHideDone'),
		compareWinnerMode: boolean('compareWinnerMode'),
	}
}

/** The settings object to save: the version and every setting but the lists. */
export function storedSettings(settings: Settings): StoredSettings {
	const { moveRecent: _recent, moveFavourites: _favourites, moveJobCodes: _jobCodes, libraryRoots: _roots, duplicateFolders: _duplicateFolders, ...rest } = settings
	return { version: SETTINGS_VERSION, ...rest }
}

/** Which lists a change touches, and whether it touches the settings object. */
export function splitChange(patch: Partial<Settings>): { object: boolean, lists: SettingsList[] } {
	const changed = Object.keys(patch)
	return {
		object: changed.some((key) => !(SETTINGS_LISTS as readonly string[]).includes(key)),
		lists: SETTINGS_LISTS.filter((name) => changed.includes(name)),
	}
}

/** What pairing reads of the settings. */
export function pairingSettings(settings: Settings): PairingSettings {
	return { rawExtensions: settings.rawExtensions, renderedExtensions: settings.renderedExtensions, folderMode: settings.folderMode }
}

/** The folder mode of the kind; an empty subfolder name takes its default. */
export function folderMode(kind: FolderMode['kind'], rawSubfolder: string, renderedSubfolder: string): FolderMode {
	if (kind === 'same-folder') {
		return { kind }
	}
	const name = (value: string, fallback: string) => value.trim() || fallback
	return { kind, rawSubfolder: name(rawSubfolder, DEFAULT_SUBFOLDERS.rawSubfolder), renderedSubfolder: name(renderedSubfolder, DEFAULT_SUBFOLDERS.renderedSubfolder) }
}

/** The settings with the typed extension added to the list, or why it is not added. */
export function addExtension(settings: Settings, list: ExtensionList, input: string): { settings: Settings } | { refused: ExtensionRefusal } {
	const extension = normalizeExtension(input)
	const refused = extensionRefusal(extension)
		?? (settings[list].includes(extension) ? 'in-this-list' : null)
		?? (settings[OTHER_LIST[list]].includes(extension) ? 'in-other-list' : null)
	return refused === null ? { settings: { ...settings, [list]: [...settings[list], extension] } } : { refused }
}

/** The settings without the extension; the last one of a list stays. */
export function removeExtension(settings: Settings, list: ExtensionList, extension: string): Settings {
	return settings[list].length > 1 ? { ...settings, [list]: settings[list].filter((listed) => listed !== extension) } : settings
}

/** Both lists, or both defaults when either is invalid or they share an extension. */
function extensionLists(raw: unknown, rendered: unknown): Pick<Settings, ExtensionList> {
	const rawExtensions = parseExtensions(raw) ?? DEFAULT_SETTINGS.rawExtensions
	const renderedExtensions = parseExtensions(rendered) ?? DEFAULT_SETTINGS.renderedExtensions
	return rawExtensions.some((extension) => renderedExtensions.includes(extension))
		? { rawExtensions: DEFAULT_SETTINGS.rawExtensions, renderedExtensions: DEFAULT_SETTINGS.renderedExtensions }
		: { rawExtensions, renderedExtensions }
}

/** The normalised list without repeats, or null when it is empty or holds an invalid extension. */
function parseExtensions(value: unknown): string[] | null {
	if (!Array.isArray(value) || value.length === 0 || !value.every((item) => typeof item === 'string')) {
		return null
	}
	const extensions = value.map(normalizeExtension)
	return extensions.every((extension) => extensionRefusal(extension) === null) ? [...new Set(extensions)] : null
}

/** The stored folder mode, the same folder when it is not a known one. */
function parseFolderMode(value: unknown): FolderMode {
	if (!isObject(value) || value.kind !== 'separate-subfolders') {
		return { kind: 'same-folder' }
	}
	const name = (field: unknown) => (typeof field === 'string' ? field : '')
	return folderMode('separate-subfolders', name(value.rawSubfolder), name(value.renderedSubfolder))
}

/** The stored swipes, each invalid direction at its default. */
function parseSwipes(value: unknown): SwipeSetting {
	const stored: Record<string, unknown> = isObject(value) ? value : {}
	const flag = (direction: 'up' | 'down') => (SWIPE_FLAGS.includes(stored[direction] as Flag | null) ? stored[direction] as Flag | null : DEFAULT_SWIPES[direction])
	return { up: flag('up'), down: flag('down') }
}

/** The stored folder paths in order without repeats; anything else is dropped. */
function parsePaths(value: unknown): string[] {
	return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string' && item.startsWith('/')))] : []
}

/** The stored priority folders in order, each normalised; anything that is no folder or repeats is dropped. */
function parseDuplicateFolders(value: unknown): string[] {
	return (Array.isArray(value) ? value : []).reduce<string[]>((folders, item) => (typeof item === 'string' ? addPriorityFolder(folders, item) : folders), [])
}

/** The stored roots in order; any that is not a string, is empty, repeats or lies inside another is dropped. */
function parseLibraryRoots(value: unknown): string[] {
	const roots: string[] = []
	for (const item of Array.isArray(value) ? value : []) {
		const added = typeof item === 'string' ? addLibraryRoot(roots, item) : null
		if (added !== null && 'roots' in added) {
			roots.splice(0, roots.length, ...added.roots)
		}
	}
	return roots
}

/** As pairing reads an extension: trimmed, without a leading dot, in lower case. */
function normalizeExtension(input: string): string {
	return input.trim().replace(/^\./, '').trim().toLowerCase()
}

/** Why the normalised extension can never mark a member, or null when it can. */
function extensionRefusal(extension: string): ExtensionRefusal | null {
	if (extension === '') {
		return 'empty'
	}
	if (extension === SIDECAR_EXTENSION) {
		return 'sidecar'
	}
	return /^[\p{L}\p{N}]+$/u.test(extension) ? null : 'invalid'
}

/** A JSON object, not a list. */
function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
