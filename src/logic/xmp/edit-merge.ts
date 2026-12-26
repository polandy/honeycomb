// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditRead } from '../edit/crs.ts'
import type { Crop, EditSettings, SourceFacts } from '../edit/schema.ts'
import type { Size } from '../loupe-zoom.ts'
import type { TurnDirection } from '../orientation.ts'
import type { XmpPacket } from './model.ts'

import { CRS } from '../edit/crs-values.ts'
import { readEdit, writeEdit } from '../edit/crs.ts'
import { flip, turn } from '../edit/geometry.ts'
import { neutral } from '../edit/schema.ts'
import { orientationOf } from '../orientation.ts'
import { editProperties } from './edit-props.ts'
import { NAMESPACE, textNode, xmpKey } from './model.ts'

/** An edit to write; settings of null reset it. */
export interface EditWrite {
	readonly settings: EditSettings | null
	/** The stored photo's size, before its orientation. */
	readonly size: Size
	readonly source: SourceFacts
	/** The EXIF orientation the photo is shown in, which the crop is drawn on. */
	readonly orientation: number
}

const RIGHT: TurnDirection = 'right'
const FULL_TURN = 4

/** How each EXIF orientation shows the stored photo: mirrored left to right, then turned right by quarters. */
const SHOWN: Readonly<Record<number, { readonly mirrored: boolean, readonly quarters: number }>> = {
	1: { mirrored: false, quarters: 0 },
	2: { mirrored: true, quarters: 0 },
	3: { mirrored: false, quarters: 2 },
	4: { mirrored: true, quarters: 2 },
	5: { mirrored: true, quarters: 3 },
	6: { mirrored: false, quarters: 1 },
	7: { mirrored: true, quarters: 1 },
	8: { mirrored: false, quarters: 3 },
}

/** Sets honeycomb's edit properties to the edit and keeps everything else (EDIT-001.7, .8). */
export function mergeEdit(packet: XmpPacket, edit: EditWrite): XmpPacket {
	const { size, source } = edit
	const stated = editProperties(packet)
	const present = new Set(stated.keys())
	const { foreign } = readEdit(stated, size, source)
	const write = edit.settings === null
		? resetEdit(size, source, present, foreign)
		: writeEdit({ ...edit.settings, crop: storedCrop(edit.settings.crop, edit.orientation) }, size, source, present, foreign)
	const properties = new Map(packet.properties)
	for (const [name, text] of write) {
		const key = editKey(name)
		if (text === null) {
			properties.delete(key)
		} else {
			properties.set(key, textNode(text, properties.get(key)?.qualifiers))
		}
	}
	return { ...packet, properties }
}

/** The edit one sidecar states, its crop on the photo as shown; `size` is the stored photo's. */
export function sidecarEdit(packet: XmpPacket, size: Size, source: SourceFacts, orientation: number): EditRead {
	const read = readEdit(editProperties(packet), size, source)
	return { ...read, settings: { ...read.settings, crop: shownCrop(read.settings.crop, orientation) } }
}

/** The same edit on the photo shown in another orientation, its crop turned with the photo. */
export function inOrientation(edit: EditWrite, orientation: number): EditWrite {
	const { settings } = edit
	if (edit.orientation === orientation) {
		return edit
	}
	return { ...edit, orientation, settings: settings === null ? null : { ...settings, crop: reorientedCrop(settings.crop, edit.orientation, orientation) } }
}

/** A crop drawn on the photo in one orientation, on the photo in another one. */
export function reorientedCrop(crop: Crop | null, from: number, to: number): Crop | null {
	return from === to ? crop : shownCrop(storedCrop(crop, from), to)
}

/** What a reset writes: a known as-shot white balance makes it remove a custom one too (EDIT-001.11). */
function resetEdit(size: Size, { kind }: SourceFacts, present: ReadonlySet<string>, foreign: readonly string[]): ReadonlyMap<string, string | null> {
	const { temperature = 0, tint = 0 } = neutral({ kind }).values
	const source = { kind, asShot: { temperature, tint } }
	return writeEdit(neutral(source), size, source, present, foreign)
}

/** The packet key of a property named `crs:Name` or `honeycomb:Name`. */
export function editKey(name: string): string {
	return xmpKey(name.startsWith(CRS) ? NAMESPACE.crs : NAMESPACE.honeycomb, name.slice(name.indexOf(':') + 1))
}

/** A crop of the stored photo on the photo as shown. */
function shownCrop(crop: Crop | null, orientation: number): Crop | null {
	if (crop === null) {
		return null
	}
	const { mirrored, quarters } = SHOWN[orientationOf(orientation)]!
	return turned(mirrored ? flip(crop) : crop, quarters)
}

/** A crop of the photo as shown on the stored photo. */
function storedCrop(crop: Crop | null, orientation: number): Crop | null {
	if (crop === null) {
		return null
	}
	const { mirrored, quarters } = SHOWN[orientationOf(orientation)]!
	const upright = turned(crop, FULL_TURN - quarters)
	return mirrored ? flip(upright) : upright
}

/** The crop after quarter turns to the right. */
function turned(crop: Crop, quarters: number): Crop {
	return Array.from({ length: quarters }).reduce<Crop>((before) => turn(before, RIGHT), crop)
}
