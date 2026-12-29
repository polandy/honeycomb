// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../decision.ts'
import type { XmpPacket, XmpTime } from './model.ts'

import { UNDECIDED } from '../decision.ts'
import { sidecarDecision } from './decision.ts'
import { LABEL_TEXTS, PROPERTY, simpleText } from './fields.ts'
import { checkedSidecar, mergeDecision } from './merge.ts'
import { EMPTY_PACKET, NAMESPACE, xmpKey, xmpName } from './model.ts'
import { readXmp } from './parse.ts'
import { keywordsOf, mergeTags, pictureTags, TAG_FIELD } from './tags.ts'

/** Develop settings and history are in the JPEG's pixels already: a sidecar holding them would apply them a second time. */
const DEVELOPED: ReadonlySet<string> = new Set([NAMESPACE.crs, NAMESPACE.darktable, NAMESPACE.honeycomb])
/** Names the extended XMP of the JPEG itself, which a sidecar does not have. */
const EXTENDED_XMP = xmpKey('http://ns.adobe.com/xmp/note/', 'HasExtendedXMP')

/** What a new sidecar that hides the JPEG's embedded XMP starts from: every value of it, also those honeycomb does not know, but develop settings; its decision in honeycomb's fields (ADR 0032, XMP-003.65). */
export function startFromEmbedded(embedded: XmpPacket, isPair: boolean): XmpPacket {
	const properties = new Map([...embedded.properties].filter(([key]) => !DEVELOPED.has(xmpName(key).namespace) && key !== EXTENDED_XMP))
	return stating({ properties, prefixes: embedded.prefixes }, sidecarDecision(embedded, isPair), isPair)
}

/** The RAW's sidecar as the JPEG's new one over its embedded XMP: what the sidecar states wins, one that states no stars, flag or label leaves the embedded ones, tags are united (DELETE-003.19). */
export function overEmbedded(sidecar: XmpPacket, embedded: XmpPacket): XmpPacket {
	const start = startFromEmbedded(embedded, false)
	const [own, inJpeg] = [sidecarDecision(sidecar, false), sidecarDecision(embedded, false)]
	const decision: Decision = {
		rating: own.rating === UNDECIDED.rating ? inJpeg.rating : own.rating,
		flag: own.flag === UNDECIDED.flag ? inJpeg.flag : own.flag,
		colourLabel: own.colourLabel ?? inJpeg.colourLabel,
		keepRaw: false,
	}
	const properties = new Map([...start.properties, ...sidecar.properties])
	if (isDarktableWithoutLabel(sidecar)) {
		properties.delete(PROPERTY.label)
	}
	const stated = stating({ properties, prefixes: new Map([...embedded.prefixes, ...sidecar.prefixes]) }, decision, false)
	const tags = pictureTags([start, sidecar])
	if (tags.length === 0) {
		return stated
	}
	const keywords = keywordsOf([start, sidecar])
	return mergeTags(keywords === null ? stated : { ...stated, properties: new Map(stated.properties).set(TAG_FIELD.subject, keywords) }, { tags, removed: [] })
}

/** The bytes of a new sidecar that holds only a decision, started from what the JPEG beside it embeds, or as they are for a JPEG without XMP (IMMICH-008.28). */
export function decidedOverEmbedded(decided: Uint8Array, embedded: XmpPacket | null, time: XmpTime): Uint8Array {
	return embedded === null ? decided : checkedSidecar(overEmbedded(readXmp(decided), embedded), false, time)
}

/** The packet with the decision written as into a new sidecar, over what it states. */
function stating(packet: XmpPacket, decision: Decision, isPair: boolean): XmpPacket {
	const stated = new Map(mergeDecision(EMPTY_PACKET, decision, { isPair, colourLabelChanged: false }).properties)
	if (isDarktableWithoutLabel(packet) || holdsUnknownLabel(packet)) {
		stated.delete(PROPERTY.label)
	}
	return { ...packet, properties: new Map([...packet.properties, ...stated]) }
}

/** Whether `xmp:Label` holds a text of the user's own label set, which stays until the colour label changes. */
function holdsUnknownLabel(packet: XmpPacket): boolean {
	const text = simpleText(packet, PROPERTY.label)
	return text !== undefined && text !== '' && !LABEL_TEXTS.some((known) => known === text)
}

/** Whether darktable wrote the packet without `xmp:Label`, which it would then show forever (`docs/dev/06-xmp-interop.md` Writing). */
function isDarktableWithoutLabel({ properties }: XmpPacket): boolean {
	return properties.has(PROPERTY.darktableVersion) && !properties.has(PROPERTY.label)
}
