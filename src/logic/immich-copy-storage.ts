// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyItem, CopyItemState, CopyQueue, CopyReason } from './immich-copy-queue.ts'
import type { RemovalItem, RemovalReason, RemovalRun, RemovalState } from './immich-remove-queue.ts'

import { COPY_REASONS } from './immich-copy-queue.ts'
import { REMOVAL_REASONS } from './immich-remove-queue.ts'

/** The version of the stored run; version 1 has no removal, another version is dropped (IMMICH-008.23, IMMICH-009.14). */
export const STORED_COPY_VERSION = 2
const WITHOUT_REMOVAL = 1

const KEY_PREFIX = 'honeycomb.immichCopy.'
const STATES: readonly CopyItemState[] = ['waiting', 'copying', 'verified', 'identical', 'skipped', 'failed', 'notCopied']
const REMOVAL_STATES: readonly RemovalState[] = ['waiting', 'removing', 'removed', 'kept', 'notRemoved', 'restored']

/** Thrown when a stored run cannot be read: not JSON, another version, or the wrong shape. */
export class StoredCopyError extends Error {}

/** The `localStorage` key of the user's stored copy run. */
export function storedCopyKey(userId: string): string {
	return KEY_PREFIX + userId
}

/** The run as stored, every picture with its state, so a reload resumes where it was. */
export function serialiseCopy(queue: CopyQueue): string {
	return JSON.stringify({ version: STORED_COPY_VERSION, runId: queue.runId, connectionId: queue.connectionId, target: queue.target, items: queue.items, removal: queue.removal?.items ?? null, kept: queue.kept, restored: queue.restored === true, restoring: queue.removal?.restoring === true })
}

/** The stored run; throws `StoredCopyError` for one it cannot read. */
export function restoreCopy(text: string): CopyQueue {
	let stored: unknown
	try {
		stored = JSON.parse(text)
	} catch (error) {
		throw new StoredCopyError('The stored copy run is not JSON.', { cause: error })
	}
	if (!isRecord(stored) || (stored.version !== STORED_COPY_VERSION && stored.version !== WITHOUT_REMOVAL) || typeof stored.runId !== 'string' || typeof stored.connectionId !== 'string' || typeof stored.target !== 'string' || !Array.isArray(stored.items)) {
		throw new StoredCopyError('The stored copy run has another version or no run id.')
	}
	const removal = stored.removal ?? null
	if ((removal !== null && !Array.isArray(removal)) || (stored.kept !== undefined && typeof stored.kept !== 'boolean')) {
		throw new StoredCopyError('The stored copy run has a broken removal.')
	}
	const run: RemovalRun | null = removal === null ? null : { items: removal.map(storedRemoval), stopping: false, ...(stored.restoring === true ? { restoring: true } : {}) }
	return { runId: stored.runId, connectionId: stored.connectionId, target: stored.target, items: stored.items.map(storedItem), stopping: false, removal: run, kept: stored.kept === true, ...(stored.restored === true ? { restored: true } : {}) }
}

/** One stored picture of the removal, checked field by field. */
function storedRemoval(value: unknown): RemovalItem {
	if (!isRecord(value) || !texts(value, ['key', 'label']) || !Array.isArray(value.assetIds) || value.assetIds.length === 0 || !value.assetIds.every((id) => typeof id === 'string')) {
		throw new StoredCopyError('A stored removal has no key or assets.')
	}
	const state = REMOVAL_STATES.find((each) => each === value.state)
	const reason = value.reason === null ? null : REMOVAL_REASONS.find((each) => each === value.reason)
	if (state === undefined || reason === undefined) {
		throw new StoredCopyError('A stored removal has an unknown state.')
	}
	return { key: value.key as string, label: value.label as string, assetIds: value.assetIds as string[], state, reason: reason as RemovalReason | null } // cast: texts() and every() checked them
}

/** One stored picture, checked field by field. */
function storedItem(value: unknown): CopyItem {
	if (!isRecord(value) || !texts(value, ['key', 'label', 'folder', 'name']) || !Number.isInteger(value.bytes) || (value.conflict !== 'suffix' && value.conflict !== 'skip')) {
		throw new StoredCopyError('A stored picture has no key, name or size.')
	}
	const { members, sidecar, state, reason, path } = value
	if (!Array.isArray(members) || members.length === 0 || !members.every((member) => isRecord(member) && texts(member, ['assetId', 'extension']))) {
		throw new StoredCopyError('A stored picture has no members.')
	}
	if (sidecar !== null && !(isRecord(sidecar) && texts(sidecar, ['extension', 'bytes']))) {
		throw new StoredCopyError('A stored picture has a broken sidecar.')
	}
	const known = STATES.find((each) => each === state)
	if (known === undefined || (reason !== null && !COPY_REASONS.includes(reason as CopyReason)) || (path !== null && typeof path !== 'string')) { // cast: includes checks it
		throw new StoredCopyError('A stored picture has an unknown state.')
	}
	return {
		key: value.key as string, // cast: texts() checked the four fields
		label: value.label as string, // cast: texts() checked it
		folder: value.folder as string, // cast: texts() checked it
		name: value.name as string, // cast: texts() checked it
		members: members.map((member) => ({ assetId: String(member.assetId), extension: String(member.extension) })),
		sidecar: sidecar === null ? null : { extension: String(sidecar.extension), bytes: String(sidecar.bytes) },
		conflict: value.conflict,
		...(value.before === true ? { before: true } : {}),
		bytes: value.bytes as number, // cast: Number.isInteger checked it
		state: known,
		reason: reason as CopyReason | null, // cast: checked against COPY_REASONS above
		path: path as string | null, // cast: checked above
	}
}

/** Whether every named field of the record is text. */
function texts(record: Record<string, unknown>, fields: readonly string[]): boolean {
	return fields.every((field) => typeof record[field] === 'string')
}

/** Whether the value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
