// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'
import type { CopyAssetFacts, SelectedAsset } from '../../../src/logic/immich-copy-pictures.ts'
import type { CopyQueue } from '../../../src/logic/immich-copy-queue.ts'

import { createCopyQueue } from '../../../src/logic/immich-copy-queue.ts'

/** Unix seconds of a local time read as UTC. */
export function at(time: string): number {
	return Date.parse(`${time}Z`) / 1000
}

/** An undecided decision, or one with the changes. */
export function decided(change: Partial<Decision> = {}): Decision {
	return { flag: 'unflagged', rating: 0, colourLabel: null, keepRaw: false, ...change }
}

/** The copy facts of an asset named `name`, taken at the local time, from a Pixel unless the model says otherwise. */
export function facts(assetId: string, name: string, time: string, change: Partial<CopyAssetFacts> = {}): CopyAssetFacts {
	return { assetId, name, size: 1000, checksum: `sum-${assetId}`, takenAt: at(time), make: 'Google', model: 'Pixel 9 Pro', kind: 'photo', motionId: null, ...change }
}

/** The facts by asset id. */
export function factMap(...all: CopyAssetFacts[]): Map<string, CopyAssetFacts> {
	return new Map(all.map((each) => [each.assetId, each]))
}

/** Each asset selected, undecided unless the decision says otherwise. */
export function selected(...ids: (string | [string, Partial<Decision>])[]): SelectedAsset[] {
	return ids.map((id) => (typeof id === 'string' ? { assetId: id, decision: decided() } : { assetId: id[0], decision: decided(id[1]) }))
}

/** A queued picture `key` of 100 bytes per letter of its key. */
export function queued(key: string, sidecar: { extension: string, bytes: string } | null = null) {
	return { key, label: `${key}.jpg`, folder: '2026/07_Juli/Trip', name: `name-${key}`, members: [{ assetId: `id-${key}`, extension: 'jpg' }], sidecar, conflict: 'suffix' as const, bytes: 100 * key.length }
}

/** A run of the pictures. */
export function run(...keys: string[]): CopyQueue {
	return createCopyQueue('copy-1', 'family', '/Photos', keys.map((key) => queued(key)))
}
