// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from './decision.ts'
import type { PictureFacts } from './name-template/render.ts'

import { parseFileName } from './file-name.ts'
import { DEFAULT_PAIRING_SETTINGS } from './pairing.ts'

/** What the copy facts endpoint answers for one Immich asset (IMMICH-008.2); `takenAt` is the local capture time read as UTC seconds. */
export interface CopyAssetFacts {
	readonly assetId: string
	readonly name: string
	readonly size: number
	readonly checksum: string
	readonly takenAt: number
	readonly make: string | null
	readonly model: string | null
	readonly kind: 'photo' | 'live' | 'video'
	readonly motionId: string | null
}

/** One file of a picture to copy: its Immich asset, the original's extension as written, size and SHA-1. */
export interface CopyMember {
	readonly assetId: string
	readonly extension: string
	readonly size: number
	readonly checksum: string
}

/** One picture to copy: its members (a RAW first, the motion part last), the original names, one set of values and the decision it carries. */
export interface CopySource {
	readonly key: string
	readonly names: readonly string[]
	readonly members: readonly CopyMember[]
	readonly facts: PictureFacts
	readonly decision: Decision
	readonly pair: boolean
	readonly bytes: number
}

/** A selected asset with its decision. */
export interface SelectedAsset {
	readonly assetId: string
	readonly decision: Decision
}

/** The pictures a selection copies, and what it left out or found missing. */
export interface CopySources {
	readonly sources: readonly CopySource[]
	/** Rejected photos the selection left out (IMMICH-008.1). */
	readonly rejected: number
	/** Pictures that are a RAW+JPEG pair (IMMICH-008.8). */
	readonly pairs: number
	/** Selected assets Immich no longer holds. */
	readonly missing: number
}

/** Whether the switches take the motion part of live photos and rejected photos along. */
export interface CopyChoices {
	readonly motion: boolean
	readonly rejects: boolean
}

const RAW = new Set(DEFAULT_PAIRING_SETTINGS.rawExtensions)
const RENDERED = new Set(DEFAULT_PAIRING_SETTINGS.renderedExtensions)

/** The selection as pictures: a RAW and a JPEG of one base name, capture second and camera become one pair; a live photo takes its motion part (IMMICH-008.8, IMMICH-008.9). */
export function copySources(selected: readonly SelectedAsset[], facts: ReadonlyMap<string, CopyAssetFacts>, choices: CopyChoices): CopySources {
	const kept = selected.filter(({ decision }) => choices.rejects || decision.flag !== 'rejected')
	const known = kept.flatMap((asset) => {
		const own = facts.get(asset.assetId)
		return own === undefined ? [] : [{ asset, facts: own }]
	})
	const groups = new Map<string, typeof known>()
	for (const each of known) {
		const key = pairKey(each.facts)
		groups.set(key, [...(groups.get(key) ?? []), each])
	}
	const sources: CopySource[] = []
	let pairs = 0
	for (const group of groups.values()) {
		const raw = group.filter(({ facts: own }) => RAW.has(parseFileName(own.name).extension))
		const rendered = group.filter(({ facts: own }) => RENDERED.has(parseFileName(own.name).extension))
		if (group.length === 2 && raw.length === 1 && rendered.length === 1) {
			pairs++
			sources.push(source([raw[0]!, rendered[0]!], facts, choices))
		} else {
			sources.push(...group.map((each) => source([each], facts, choices)))
		}
	}
	return { sources: sources.sort((a, b) => a.facts.captureTime! - b.facts.captureTime! || a.names[0]!.localeCompare(b.names[0]!)), rejected: selected.length - kept.length, pairs, missing: kept.length - known.length }
}

/** The base name, capture second and camera that make two assets one pair. */
function pairKey(facts: CopyAssetFacts): string {
	return [parseFileName(facts.name).baseName.toLowerCase(), facts.takenAt, facts.model ?? '', facts.kind === 'video' ? facts.assetId : ''].join('\u0000')
}

/** One picture of the members, the RAW's values first, the motion part of a live photo after them when the switch takes it. */
function source(members: readonly { readonly asset: SelectedAsset, readonly facts: CopyAssetFacts }[], facts: ReadonlyMap<string, CopyAssetFacts>, choices: CopyChoices): CopySource {
	const first = members[0]!.facts
	const motion = members.flatMap(({ facts: own }) => {
		const part = own.motionId === null || !choices.motion ? undefined : facts.get(own.motionId)
		return part === undefined ? [] : [part]
	})
	const all = [...members.map(({ facts: own }) => own), ...motion]
	const decided = members.find(({ asset }) => asset.decision.flag !== 'unflagged' || asset.decision.rating > 0 || asset.decision.colourLabel !== null) ?? members[0]!
	return {
		key: first.assetId,
		names: members.map(({ facts: own }) => own.name),
		members: all.map((own) => ({ assetId: own.assetId, extension: own.name.slice(own.name.lastIndexOf('.') + 1), size: own.size, checksum: own.checksum })),
		facts: { baseName: parseFileName(first.name).baseName, captureTime: first.takenAt, mtime: first.takenAt, mtimeOffsetMinutes: 0, make: first.make, model: first.model },
		decision: decided.asset.decision,
		pair: members.length === 2,
		bytes: all.reduce((sum, own) => sum + own.size, 0),
	}
}
