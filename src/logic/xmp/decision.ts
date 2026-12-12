// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ColourLabel, Decision, Flag } from '../decision.ts'
import type { XmpPacket } from './model.ts'

import { COLOUR_LABELS, sameDecision } from '../decision.ts'
import { DARKTABLE_LABELS, integerOf, LABEL_TEXTS, PICK_LABEL, PROPERTY, realOf, simpleText, XMP_TRUE } from './fields.ts'
import { XmpError } from './model.ts'
import { readXmp } from './parse.ts'

/** A sidecar of a picture as read: name, modification time, whether it is the RAW member's, and bytes. */
export interface SidecarBytes {
	readonly name: string
	readonly mtime: number
	readonly ofRaw: boolean
	readonly bytes: Uint8Array
}

/** What one sidecar states, each value `null` where it states nothing; Keep RAW without the pair rule (ADR 0032). A rating of −1 marks a reject derived only from `xmp:Rating` −1. */
export interface SidecarValues {
	readonly rating: number | null
	readonly flag: Flag | null
	readonly colourLabel: ColourLabel | null
	readonly keepRaw: boolean | null
	/** The EXIF orientation 1 to 8 the sidecar states in `tiff:Orientation`, which digiKam writes when it rotates (LOUPE-004.3). */
	readonly orientation: number | null
}

/** The decision of a picture's sidecars: the winner, the sidecars that disagree with it and the refused ones. */
export interface PictureSidecarDecision {
	readonly winner: { readonly name: string, readonly decision: Decision } | null
	readonly disagreeing: readonly string[]
	readonly refused: readonly { readonly name: string, readonly error: XmpError }[]
}

const MAX_RATING = 5
export const MIN_ORIENTATION = 1
export const MAX_ORIENTATION = 8
const REJECTED_RATING = -1
const MAX_URGENCY = 8
const MAX_PICK_LABEL = PICK_LABEL.accepted
const PICK = { accepted: 1, rejected: -1 } as const

/** The decision one sidecar states, each value from its first valid source (`docs/dev/06-xmp-interop.md` Reading). */
export function sidecarDecision(packet: XmpPacket, isPair: boolean): Decision {
	return decisionOfValues(sidecarValues(packet), isPair)
}

/** What one sidecar states, each value from its first valid source, `null` where none is valid. */
export function sidecarValues(packet: XmpPacket): SidecarValues {
	const keepRaw = simpleText(packet, PROPERTY.keepRaw)
	const flag = readFlag(packet)
	return {
		rating: flag.ratingOnly ? REJECTED_RATING : readRating(packet),
		flag: flag.flag,
		colourLabel: readColourLabel(packet),
		keepRaw: keepRaw === undefined ? null : keepRaw.trim().toLowerCase() === XMP_TRUE.toLowerCase(),
		orientation: readOrientation(packet),
	}
}

/** The orientation `tiff:Orientation` states when it is a whole number from 1 to 8, else null. */
function readOrientation(packet: XmpPacket): number | null {
	const orientation = integerOf(simpleText(packet, PROPERTY.orientation))
	return orientation !== null && orientation >= MIN_ORIENTATION && orientation <= MAX_ORIENTATION ? orientation : null
}

/** Whether the values reject only through `xmp:Rating` −1, which digiKam shows as no label (ADR 0032). */
export function isRatingOnlyReject(values: SidecarValues): boolean {
	return values.rating === REJECTED_RATING
}

/** The decision the values make, what they leave out undecided, Keep RAW only for a pair. */
export function decisionOfValues(values: SidecarValues, isPair: boolean): Decision {
	return { rating: Math.max(values.rating ?? 0, 0), colourLabel: values.colourLabel, flag: values.flag ?? 'unflagged', keepRaw: isPair && values.keepRaw === true }
}

/** The newest readable sidecar decides as a whole, a tie goes to the RAW member's; disagreements and refusals are reported. */
export function pictureSidecarDecision(sidecars: readonly SidecarBytes[], isPair: boolean): PictureSidecarDecision {
	const read: { readonly sidecar: SidecarBytes, readonly decision: Decision }[] = []
	const refused: { readonly name: string, readonly error: XmpError }[] = []
	for (const sidecar of sidecars) {
		try {
			read.push({ sidecar, decision: sidecarDecision(readXmp(sidecar.bytes), isPair) })
		} catch (error) {
			if (!(error instanceof XmpError)) {
				throw error
			}
			refused.push({ name: sidecar.name, error })
		}
	}
	const best = read.reduce<typeof read[number] | null>((winner, candidate) => (winner === null || isNewer(candidate.sidecar, winner.sidecar) ? candidate : winner), null)
	if (best === null) {
		return { winner: null, disagreeing: [], refused }
	}
	const disagreeing = read.filter((other) => !sameDecision(other.decision, best.decision)).map((other) => other.sidecar.name)
	return { winner: { name: best.sidecar.name, decision: best.decision }, disagreeing, refused }
}

/** Whether a sidecar wins over another: newer, or as new and the RAW member's. */
export function isNewer(candidate: Pick<SidecarBytes, 'mtime' | 'ofRaw'>, winner: Pick<SidecarBytes, 'mtime' | 'ofRaw'>): boolean {
	return candidate.mtime > winner.mtime || (candidate.mtime === winner.mtime && candidate.ofRaw && !winner.ofRaw)
}

/** `xmp:Rating` 0–5 rounded down; anything else is none. */
function readRating(packet: XmpPacket): number | null {
	const rating = realOf(simpleText(packet, PROPERTY.rating))
	return rating !== null && rating >= 0 && rating <= MAX_RATING ? Math.floor(rating) : null
}

/** PickLabel, then pick (0 skipped), then good, then rating −1, else none; `ratingOnly` when a packet without `darktable:xmp_version` rejects by rating −1 alone. */
function readFlag(packet: XmpPacket): { flag: Flag | null, ratingOnly: boolean } {
	const flag = flagOfPicks(packet)
	if (flag !== null) {
		return { flag, ratingOnly: false }
	}
	const rejected = realOf(simpleText(packet, PROPERTY.rating)) === REJECTED_RATING
	return { flag: rejected ? 'rejected' : null, ratingOnly: rejected && !packet.properties.has(PROPERTY.darktableVersion) }
}

/** The flag of PickLabel, pick or good, whichever is valid first. */
function flagOfPicks(packet: XmpPacket): Flag | null {
	const pickLabel = integerOf(simpleText(packet, PROPERTY.pickLabel))
	if (pickLabel !== null && pickLabel >= PICK_LABEL.none && pickLabel <= MAX_PICK_LABEL) {
		return pickLabel === PICK_LABEL.accepted ? 'picked' : (pickLabel === PICK_LABEL.rejected ? 'rejected' : 'unflagged')
	}
	const pick = integerOf(simpleText(packet, PROPERTY.pick))
	if (pick === PICK.accepted || pick === PICK.rejected) {
		return pick === PICK.accepted ? 'picked' : 'rejected'
	}
	const good = simpleText(packet, PROPERTY.good)?.trim().toLowerCase()
	if (good === 'true' || good === 'false') {
		return good === 'true' ? 'picked' : 'rejected'
	}
	return null
}

/** ColorLabel, then a known `xmp:Label` text in exact case, then the lowest darktable index, then `photoshop:Urgency` 1–8 as digiKam's index, else none. */
function readColourLabel(packet: XmpPacket): ColourLabel | null {
	const index = integerOf(simpleText(packet, PROPERTY.colorLabel))
	if (index !== null && index >= 0 && index <= COLOUR_LABELS.length) {
		return indexedLabel(index)
	}
	const text = simpleText(packet, PROPERTY.label)
	const labelIndex = LABEL_TEXTS.findIndex((known) => known === text)
	if (labelIndex >= 0) {
		return indexedLabel(labelIndex)
	}
	return lowestDarktableLabel(packet) ?? urgencyLabel(packet)
}

/** The colour label of `photoshop:Urgency`, which digiKam reads as its index; only 1 to 8 are an IPTC urgency. */
function urgencyLabel(packet: XmpPacket): ColourLabel | null {
	const urgency = integerOf(simpleText(packet, PROPERTY.urgency))
	return urgency !== null && urgency >= 1 && urgency <= MAX_URGENCY ? indexedLabel(urgency) : null
}

/** The colour label of digiKam's index, 0 being none. */
function indexedLabel(index: number): ColourLabel | null {
	return COLOUR_LABELS[index - 1] ?? null
}

/** The colour label of the lowest valid index in `darktable:colorlabels`, or none. */
function lowestDarktableLabel(packet: XmpPacket): ColourLabel | null {
	const node = packet.properties.get(PROPERTY.colorlabels)
	if (node?.value.kind !== 'array') {
		return null
	}
	const indexes = node.value.items
		.map((item) => integerOf(item.value.kind === 'text' ? item.value.text : undefined))
		.filter((index): index is number => index !== null && index >= 0 && index < DARKTABLE_LABELS.length)
	return indexes.length === 0 ? null : DARKTABLE_LABELS[Math.min(...indexes)] ?? null
}
