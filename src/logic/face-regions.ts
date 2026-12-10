// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShareRect } from './compare-view.ts'
import type { XmpFields, XmpNode, XmpPacket } from './xmp/model.ts'

import { xmpKey } from './xmp/model.ts'

/** The Metadata Working Group regions namespace and the Adobe area type (ADR 0096). */
const MWG_RS = 'http://www.metadataworkinggroup.com/schemas/regions/'
const ST_AREA = 'http://ns.adobe.com/xmp/sType/Area#'

/** The region type and area unit the jump reads. */
const FACE = 'Face'
const NORMALIZED = 'normalized'

/** The fields of a struct node, or null for another value. */
function structOf(node: XmpNode | undefined): XmpFields | null {
	return node?.value.kind === 'struct' ? node.value.fields : null
}

/** The text of a struct field, or null. */
function textOf(fields: XmpFields, namespace: string, local: string): string | null {
	const value = fields.get(xmpKey(namespace, local))?.value
	return value?.kind === 'text' ? value.text : null
}

/** A normalized area turned from its centre to its top-left corner and kept inside the photo, or null. */
function areaOf(area: XmpFields): ShareRect | null {
	if (textOf(area, ST_AREA, 'unit') !== NORMALIZED) {
		return null
	}
	const numberOf = (local: string) => Number(textOf(area, ST_AREA, local) ?? Number.NaN)
	const [x, y, w, h] = [numberOf('x'), numberOf('y'), numberOf('w'), numberOf('h')]
	const left = Math.max(0, x - w / 2)
	const top = Math.max(0, y - h / 2)
	const width = Math.min(1, x + w / 2) - left
	const height = Math.min(1, y + h / 2) - top
	return width > 0 && height > 0 ? { x: left, y: top, width, height } : null
}

/** The face boxes of a packet's MWG regions, as shares of the photo as shown (SERIES-010.20). */
export function faceRegions(packet: XmpPacket | null): ShareRect[] {
	const regions = structOf(packet?.properties.get(xmpKey(MWG_RS, 'Regions')))
	const list = regions?.get(xmpKey(MWG_RS, 'RegionList'))?.value
	if (list?.kind !== 'array') {
		return []
	}
	return list.items.flatMap((item) => {
		const region = structOf(item)
		const area = region !== null && textOf(region, MWG_RS, 'Type') === FACE ? structOf(region.get(xmpKey(MWG_RS, 'Area'))) : null
		const box = area === null ? null : areaOf(area)
		return box === null ? [] : [box]
	})
}
