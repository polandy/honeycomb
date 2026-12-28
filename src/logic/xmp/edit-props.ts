// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { XmpPacket } from './model.ts'

import { simpleText } from './fields.ts'
import { NAMESPACE, PREFERRED_PREFIXES, xmpName } from './model.ts'

/** The namespaces an edit is made of. */
const EDIT_NAMESPACES: ReadonlySet<string> = new Set([NAMESPACE.crs, NAMESPACE.honeycomb])

/** The `crs:` and `honeycomb:` properties of a packet by prefixed name; a structure or list has an empty text. */
export function editProperties(packet: XmpPacket): ReadonlyMap<string, string> {
	const props = new Map<string, string>()
	for (const key of packet.properties.keys()) {
		const { namespace, local } = xmpName(key)
		if (EDIT_NAMESPACES.has(namespace)) {
			props.set(`${PREFERRED_PREFIXES.get(namespace)}:${local}`, simpleText(packet, key) ?? '')
		}
	}
	return props
}
