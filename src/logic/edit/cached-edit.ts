// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { XmpPacket } from '../xmp/model.ts'
import type { EditRead } from './crs.ts'
import type { SourceFacts } from './schema.ts'

import { editProperties } from '../xmp/edit-props.ts'
import { AS_SHOT_NOTE } from './crs-values.ts'
import { EDIT_PROPERTIES, HAS_SETTINGS, readEdit } from './crs.ts'

/** Properties that alone make no edit. */
const NO_EDIT_ALONE: ReadonlySet<string> = new Set([HAS_SETTINGS, ...Object.values(AS_SHOT_NOTE)])

/** The edit properties of a sidecar as the XMP cache holds them, a JSON object with sorted keys; null without an edit (EDIT-001.16). */
export function cachedEdit(packet: XmpPacket): string | null {
	const props = editProperties(packet)
	const names = [...props.keys()].filter((name) => EDIT_PROPERTIES.has(name)).sort()
	return names.every((name) => NO_EDIT_ALONE.has(name)) ? null : JSON.stringify(Object.fromEntries(names.map((name) => [name, props.get(name)])))
}

/** The edit of a cached text, its crop on the stored photo of `size`; null for a text `cachedEdit` did not write. */
export function editOfCache(text: string, size: Size, source: SourceFacts): EditRead | null {
	const props = propertiesOf(text)
	return props === null ? null : readEdit(props, size, source)
}

/** The properties of a JSON object of texts, or null for any other text. */
function propertiesOf(text: string): ReadonlyMap<string, string> | null {
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch {
		return null
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		return null
	}
	const entries = Object.entries(parsed)
	return entries.every((entry): entry is [string, string] => typeof entry[1] === 'string') ? new Map(entries) : null
}
