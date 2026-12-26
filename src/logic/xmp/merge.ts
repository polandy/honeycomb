// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision, DecisionDelta } from '../decision.ts'
import type { XmpNode, XmpPacket, XmpTime } from './model.ts'

import { sameDecision } from '../decision.ts'
import { EDIT_PROPERTIES } from '../edit/crs.ts'
import { sameTags } from '../tag.ts'
import { MAX_ORIENTATION, MIN_ORIENTATION, sidecarDecision, sidecarValues } from './decision.ts'
import { editProperties } from './edit-props.ts'
import { colourLabelIndex, DARKTABLE_LABELS, LABEL_TEXTS, PICK_LABEL, PROPERTY, realOf, simpleText, XMP_FALSE, XMP_TRUE } from './fields.ts'
import { EMPTY_PACKET, textNode, XmpError, XmpSelfCheckError } from './model.ts'
import { readXmp } from './parse.ts'
import { patchXmp } from './patch.ts'
import { serializeXmp } from './serialize.ts'
import { sidecarTags } from './tags.ts'

/** What a merge needs besides the decision: whether the picture is a pair and whether its colour label changed. */
export interface MergeContext {
	readonly isPair: boolean
	readonly colourLabelChanged: boolean
}

/** A sidecar read before a write: its bytes and its packet. */
export interface ReadSidecar {
	readonly bytes: Uint8Array
	readonly packet: XmpPacket
}

const PICK = { picked: '1', rejected: '-1' } as const
const REJECTED_RATING = -1

/** The properties each decision field writes, digiKam's flag set first. */
const GROUPS: readonly (readonly [keyof Decision, readonly string[]])[] = [
	['rating', [PROPERTY.rating]],
	['flag', [PROPERTY.pickLabel, PROPERTY.pick, PROPERTY.good]],
	['colourLabel', [PROPERTY.colorLabel, PROPERTY.label, PROPERTY.colorlabels]],
	['keepRaw', [PROPERTY.keepRaw]],
]

/** Sets honeycomb's properties to the decision and keeps everything else (`docs/dev/06-xmp-interop.md` Writing). */
export function mergeDecision(packet: XmpPacket, decision: Decision, context: MergeContext): XmpPacket {
	const properties = new Map(packet.properties)
	const set = (key: string, text: string | undefined): void => {
		if (text === undefined) {
			properties.delete(key)
		} else {
			properties.set(key, textNode(text, properties.get(key)?.qualifiers))
		}
	}
	const { flag } = decision
	set(PROPERTY.rating, String(decision.rating))
	set(PROPERTY.pickLabel, flag === 'unflagged' ? pendingPickLabel(packet) : String(flag === 'picked' ? PICK_LABEL.accepted : PICK_LABEL.rejected))
	set(PROPERTY.pick, flag === 'unflagged' ? undefined : PICK[flag])
	set(PROPERTY.good, flag === 'unflagged' ? undefined : (flag === 'picked' ? XMP_TRUE : XMP_FALSE))
	const index = colourLabelIndex(decision.colourLabel)
	set(PROPERTY.colorLabel, String(index))
	const isDarktable = packet.properties.has(PROPERTY.darktableVersion)
	if (!isDarktable || packet.properties.has(PROPERTY.label)) {
		set(PROPERTY.label, index === 0 ? undefined : LABEL_TEXTS[index])
	}
	if (isDarktable && context.colourLabelChanged) {
		const darktableIndex = decision.colourLabel === null ? -1 : DARKTABLE_LABELS.indexOf(decision.colourLabel)
		if (darktableIndex < 0) {
			properties.delete(PROPERTY.colorlabels)
		} else {
			properties.set(PROPERTY.colorlabels, darktableList(darktableIndex))
		}
	}
	if (context.isPair) {
		set(PROPERTY.keepRaw, decision.keepRaw ? XMP_TRUE : undefined)
	}
	return { ...packet, properties }
}

/** Applies the delta to the decision the sidecar states and writes the fields whose value changes; a sidecar without properties gets the whole set (ADR 0032, ADR 0089). */
export function mergeDelta(packet: XmpPacket, delta: DecisionDelta, isPair: boolean, base: Decision = sidecarDecision(packet, isPair)): XmpPacket {
	const stated = sidecarDecision(packet, isPair)
	const decision = { ...base, ...delta }
	const whole = mergeDecision(packet, decision, { isPair, colourLabelChanged: stated.colourLabel !== decision.colourLabel })
	if (packet.properties.size === 0) {
		return whole
	}
	const ratingReject = realOf(simpleText(packet, PROPERTY.rating)) === REJECTED_RATING
	const properties = new Map(packet.properties)
	for (const [field, keys] of GROUPS) {
		if (stated[field] === decision[field] && !(ratingReject && (field === 'rating' || field === 'flag'))) {
			continue
		}
		const held = keys.filter((key) => packet.properties.has(key))
		for (const key of field === 'flag' && held.length > 0 ? held : keys) {
			const node = whole.properties.get(key)
			if (node === undefined) {
				properties.delete(key)
			} else {
				properties.set(key, node)
			}
		}
	}
	return { ...packet, properties }
}

/** Merges the delta into a sidecar's bytes, or a new one, and writes it at the time; a refused sidecar throws its `XmpError`. */
export function writeSidecar(existing: Uint8Array | null, delta: DecisionDelta, isPair: boolean, time: XmpTime): Uint8Array {
	const read = existing === null ? null : { bytes: existing, packet: readXmp(existing) }
	return checkedSidecar(mergeDelta(read?.packet ?? EMPTY_PACKET, delta, isPair), isPair, time, read)
}

/** The packet with `tiff:Orientation` set and everything else kept; a value other than 1 to 8 throws a `RangeError`. */
export function mergeOrientation(packet: XmpPacket, orientation: number): XmpPacket {
	if (!Number.isInteger(orientation) || orientation < MIN_ORIENTATION || orientation > MAX_ORIENTATION) {
		throw new RangeError(`orientation must be ${MIN_ORIENTATION} to ${MAX_ORIENTATION}, got ${orientation}`)
	}
	const properties = new Map(packet.properties).set(PROPERTY.orientation, textNode(String(orientation), packet.properties.get(PROPERTY.orientation)?.qualifiers))
	return { ...packet, properties }
}

/** The sidecar's bytes with `tiff:Orientation` set and everything else kept, or a new sidecar with it alone; refused for a value other than 1 to 8 (LOUPE-004.3). */
export function writeOrientation(existing: Uint8Array | null, orientation: number, time: XmpTime): Uint8Array {
	const read = existing === null ? null : { bytes: existing, packet: readXmp(existing) }
	const bytes = checkedSidecar(mergeOrientation(read?.packet ?? EMPTY_PACKET, orientation), false, time, read)
	if (sidecarValues(readXmp(bytes)).orientation !== orientation) {
		throw new XmpSelfCheckError()
	}
	return bytes
}

/** The merged packet written, an existing sidecar patched in place, once its bytes read back with its decision, tags and edit and give no property two values; otherwise `XmpSelfCheckError` (XMP-001.32). The `declared` namespaces stay declared. */
export function checkedSidecar(merged: XmpPacket, isPair: boolean, time: XmpTime, existing: ReadSidecar | null = null, declared?: ReadonlySet<string>): Uint8Array {
	const patchable = existing !== null && (merged.conflicts ?? []).length === 0
	const bytes = (patchable ? patchXmp(existing.bytes, existing.packet, merged, declared) : null) ?? serializeXmp(merged, time)
	let read: XmpPacket
	try {
		read = readXmp(bytes)
	} catch (error) {
		if (!(error instanceof XmpError)) {
			throw error
		}
		throw new XmpSelfCheckError()
	}
	if ((read.conflicts ?? []).length > 0 || !sameDecision(sidecarDecision(read, isPair), sidecarDecision(merged, isPair)) || !sameTags(sidecarTags(read), sidecarTags(merged)) || !sameEdit(read, merged)) {
		throw new XmpSelfCheckError()
	}
	return bytes
}

/** Whether both packets hold the same texts of honeycomb's edit properties. */
function sameEdit(left: XmpPacket, right: XmpPacket): boolean {
	const [ofLeft, ofRight] = [editProperties(left), editProperties(right)]
	return [...EDIT_PROPERTIES].every((name) => ofLeft.get(name) === ofRight.get(name))
}

/** digiKam's pending pick label when the sidecar has it, so an unflagged picture keeps it. */
function pendingPickLabel(packet: XmpPacket): string | undefined {
	const pending = String(PICK_LABEL.pending)
	return simpleText(packet, PROPERTY.pickLabel)?.trim() === pending ? pending : undefined
}

/** darktable's colour label list holding one index. */
function darktableList(index: number): XmpNode {
	return { value: { kind: 'array', array: 'Seq', items: [textNode(String(index))] }, qualifiers: EMPTY_PACKET.properties }
}
