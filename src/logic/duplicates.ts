// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How alike the copies of a group are (DUPLICATES-002). */
export type DuplicateTier = 'exact' | 'same'

/** The tier of copies that are not proven equal file by file. */
export const SAME_IMAGE = 'same' satisfies DuplicateTier

/** What a file of a copy is. */
export const FILE_ROLE = { RAW: 'raw', RENDERED: 'rendered', SIDECAR: 'sidecar' } as const satisfies Record<string, DuplicateFile['role']>

/** Whether a group is clear, needs a look (`check`) or has no keeper (`decide`). */
export type DuplicateStatus = 'clear' | 'check' | 'decide'

/** The rule that chose a group's keeper. */
export type KeeperRule = 'folder' | 'pair' | 'original' | 'pixels' | 'metadata' | 'oldest'

/** Why a copy stays, whatever is kept (DUPLICATES-006.27). */
export type KeptReason = 'version' | 'unreadable' | 'notPermitted' | 'noTrashBin' | 'tooLarge'

/** One file of a copy. */
export interface DuplicateFile {
	readonly fileId: number
	readonly name: string
	readonly size: number
	readonly etag: string
	readonly role: 'raw' | 'rendered' | 'sidecar'
}

/** One copy of a photo: its folder and files, the lead file first by role. */
export interface DuplicateCopy {
	readonly lead: number
	readonly folder: string
	readonly files: readonly DuplicateFile[]
	readonly width: number | null
	readonly height: number | null
	readonly captureTime: number | null
	readonly camera: string | null
	readonly export: boolean
	readonly flag: string | null
	readonly keepRaw: boolean
	readonly rating: number | null
	readonly colourLabel: string | null
	readonly tags: readonly string[]
	/** Its folder belongs to *Selection folders*: never removed here (DUPLICATES-006). */
	readonly locked: boolean
	/** Why it is never offered for removal; null for a copy that may go. */
	readonly kept: KeptReason | null
}

/** One duplicate group as `GET /api/v1/duplicates` gives it (DUPLICATES-002). */
export interface DuplicateGroup {
	readonly id: string
	readonly tier: DuplicateTier
	readonly status: DuplicateStatus
	readonly reason: string | null
	readonly keeper: number | null
	readonly rule: KeeperRule | null
	readonly savedBytes: number | null
	readonly copies: readonly DuplicateCopy[]
}

/** One page of the duplicate groups with the number of all of them (DUPLICATES-002.14). */
export interface DuplicateGroupPage {
	readonly groups: DuplicateGroup[]
	readonly total: number
}

/** The phases of the library hashing. */
export type RunPhase = 'content' | 'rendered' | 'raw'

/** The library hashing as `GET /api/v1/duplicates/run` gives it (DUPLICATES-003). */
export interface DuplicateRun {
	readonly state: 'idle' | 'running'
	readonly done: number
	readonly total: number
	readonly phases: readonly { readonly phase: RunPhase, readonly done: number, readonly total: number }[]
}

/** The tabs of the page: every group, or one tier. */
export type DuplicateTab = 'all' | DuplicateTier

/** How the list is ordered: the server's most saved first, or by tier. */
export type DuplicateSort = 'saved' | 'tier'

/** What the list shows. */
export interface DuplicateView {
	readonly tab: DuplicateTab
	readonly sort: DuplicateSort
	readonly needsDecision: boolean
}

const TIERS: readonly string[] = ['exact', 'same']
const STATUSES: readonly string[] = ['clear', 'check', 'decide']
const RULES: readonly string[] = ['folder', 'pair', 'original', 'pixels', 'metadata', 'oldest']
const ROLES: readonly string[] = ['raw', 'rendered', 'sidecar']
const KEPT_REASONS: readonly string[] = ['version', 'unreadable', 'notPermitted', 'noTrashBin', 'tooLarge']
const PHASES: readonly string[] = ['content', 'rendered', 'raw']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isNumberOrNull = (value: unknown) => value === null || typeof value === 'number'
const isStringOrNull = (value: unknown) => value === null || typeof value === 'string'

/** Whether a value is one file of a copy: id, name, etag and a known role. */
function isFile(value: unknown): value is DuplicateFile {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.name === 'string' && typeof value.size === 'number' && typeof value.etag === 'string' && typeof value.role === 'string' && ROLES.includes(value.role)
}

/** Whether a value is one copy: its lead id, folder and files. */
function isCopy(value: unknown): value is DuplicateCopy {
	return isRecord(value) && typeof value.lead === 'number' && typeof value.folder === 'string' && Array.isArray(value.files) && value.files.every(isFile)
		&& isNumberOrNull(value.width) && isNumberOrNull(value.height) && isNumberOrNull(value.captureTime) && isNumberOrNull(value.rating)
		&& isStringOrNull(value.camera) && isStringOrNull(value.flag) && isStringOrNull(value.colourLabel)
		&& typeof value.export === 'boolean' && typeof value.keepRaw === 'boolean' && typeof value.locked === 'boolean'
		&& (value.kept === null || (typeof value.kept === 'string' && KEPT_REASONS.includes(value.kept)))
		&& Array.isArray(value.tags) && value.tags.every((tag) => typeof tag === 'string')
}

/** Whether a value is one group as the server sends it. */
export function isDuplicateGroup(value: unknown): value is DuplicateGroup {
	return isRecord(value)
		&& typeof value.id === 'string'
		&& typeof value.tier === 'string' && TIERS.includes(value.tier)
		&& typeof value.status === 'string' && STATUSES.includes(value.status)
		&& (value.reason === null || typeof value.reason === 'string')
		&& isNumberOrNull(value.keeper) && isNumberOrNull(value.savedBytes)
		&& (value.rule === null || (typeof value.rule === 'string' && RULES.includes(value.rule)))
		&& Array.isArray(value.copies) && value.copies.length > 0 && value.copies.every(isCopy)
}

/** Whether a value is the run as the server sends it. */
export function isDuplicateRun(value: unknown): value is DuplicateRun {
	return isRecord(value)
		&& (value.state === 'idle' || value.state === 'running')
		&& typeof value.done === 'number' && typeof value.total === 'number'
		&& Array.isArray(value.phases)
		&& value.phases.every((phase) => isRecord(phase) && typeof phase.phase === 'string' && PHASES.includes(phase.phase) && typeof phase.done === 'number' && typeof phase.total === 'number')
}

/** How many groups the tabs name. */
export function tierCounts(groups: readonly DuplicateGroup[]): { all: number, exact: number, same: number } {
	return { all: groups.length, exact: groups.filter((group) => group.tier === 'exact').length, same: groups.filter((group) => group.tier === 'same').length }
}

/** Whether a group has no clear suggestion: no keeper, or a copy to look at. */
export function needsDecision(group: DuplicateGroup): boolean {
	return group.status !== 'clear'
}

/** The groups the view lists, in the server's order or exact before same image (stable inside a tier). */
export function visibleGroups(groups: readonly DuplicateGroup[], view: DuplicateView): DuplicateGroup[] {
	const shown = groups.filter((group) => (view.tab === 'all' || group.tier === view.tab) && (!view.needsDecision || needsDecision(group)))
	return view.sort === 'tier' ? [...shown].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier)) : shown
}

/** The lead file of a copy: its rendered file, else its RAW. */
export function leadFile(copy: DuplicateCopy): DuplicateFile | null {
	return copy.files.find((file) => file.role === 'rendered') ?? copy.files.find((file) => file.role === 'raw') ?? null
}

/** The copy a group shows and the keeper's name come from: the keeper, else the first copy. */
export function shownCopy(group: DuplicateGroup): DuplicateCopy {
	return group.copies[group.keeper ?? 0] ?? group.copies[0]!
}

/** The file name of the suggested keeper, null for a group without one. */
export function keeperName(group: DuplicateGroup): string | null {
	return group.keeper === null ? null : (leadFile(group.copies[group.keeper]!)?.name ?? null)
}

/** Whether the run goes on, so its status is asked for again. */
export function runGoesOn(run: DuplicateRun | null): boolean {
	return run?.state === 'running'
}

/** A number that changes with the etag, for the `v` of an immutable preview URL (ADR 0084). */
export function etagVersion(etag: string): number {
	let hash = 0
	for (const char of etag) {
		hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
	}
	return hash
}
