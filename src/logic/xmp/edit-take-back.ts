// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditWrite } from './edit-merge.ts'
import type { ReadSidecar } from './merge.ts'
import type { XmpFields, XmpNode, XmpPacket, XmpTime } from './model.ts'

import { EDIT_PROPERTIES, SETTINGS_MARKS } from '../edit/crs.ts'
import { editKey, mergeEdit } from './edit-merge.ts'
import { PROPERTY } from './fields.ts'
import { checkedSidecar, mergeOrientation } from './merge.ts'
import { NAMESPACE, xmpName } from './model.ts'
import { readXmp } from './parse.ts'
import { declaredNamespaces, sameNode } from './patch.ts'
import { sameBytes } from './same-bytes.ts'

/** What one save did to one sidecar: its bytes before, null when the save created it, and after. */
export interface SidecarTrace {
	readonly path: string
	readonly before: Uint8Array | null
	readonly after: Uint8Array
	/** Whether the server failed on the save, so it may not have written it. */
	readonly isUnsure?: boolean
}

/** A save to take back: `to` is the picture's edit before it, for a sidecar it created; `turns` where it turned the photo. */
export interface Reversal {
	readonly trace: SidecarTrace
	readonly to: EditWrite
	readonly turns: boolean
}

const MARKS: ReadonlySet<string> = new Set([...SETTINGS_MARKS].map(editKey))
/** Every property the save of an edit may change, the orientation aside. */
const EDIT_KEYS: ReadonlySet<string> = new Set([...[...EDIT_PROPERTIES].map(editKey), ...MARKS])

/** The sidecar without what the save's edit changed in it; what was written since stays (EDIT-004.13). */
export function takenBack(sidecar: ReadSidecar, { trace, to, turns }: Reversal, isPair: boolean, time: XmpTime): ReadSidecar {
	const after = readXmp(trace.after)
	const before = trace.before === null ? withoutEdit(after, to, turns) : readXmp(trace.before)
	const changed = [...new Set([...before.properties.keys(), ...after.properties.keys()])]
		.filter((key) => !isSame(before.properties.get(key), after.properties.get(key)))
	const isOwn = (key: string) => EDIT_KEYS.has(key) || (turns && key === PROPERTY.orientation)
	// A sidecar written anew got a date beside the edit.
	if (trace.before !== null && sameBytes(sidecar.bytes, trace.after) && changed.every((key) => isOwn(key) || key === PROPERTY.metadataDate)) {
		return { bytes: trace.before, packet: before }
	}
	const properties = new Map(sidecar.packet.properties)
	for (const key of changed.filter((each) => isOwn(each) && isSame(properties.get(each), after.properties.get(each)))) {
		restore(properties, key, before.properties.get(key))
	}
	if (hasNewSettings(properties, before.properties)) {
		MARKS.forEach((key) => restore(properties, key, properties.get(key) ?? sidecar.packet.properties.get(key)))
	}
	const declared = trace.before === null ? new Set<string>() : declaredNamespaces(trace.before)
	const bytes = checkedSidecar({ ...sidecar.packet, properties }, isPair, time, sidecar, declared)
	return { bytes, packet: readXmp(bytes) }
}

/** The sidecar a save may have created, as its undo leaves it: a save to its path writes it, or answers with the file that is there (EDIT-004.22). */
export function createdTakenBack({ trace, to, turns }: Reversal, isPair: boolean, time: XmpTime): Uint8Array {
	return checkedSidecar(withoutEdit(readXmp(trace.after), to, turns), isPair, time)
}

/** A sidecar the save created, with the edit from before it. */
function withoutEdit(created: XmpPacket, to: EditWrite, turns: boolean): XmpPacket {
	const properties = new Map([...created.properties].filter(([key]) => !EDIT_KEYS.has(key)))
	const former = mergeEdit({ ...created, properties }, to)
	return turns ? mergeOrientation(former, to.orientation) : former
}

/** Whether the sidecar holds a setting that came after the save, which the marks belong to now. */
function hasNewSettings(properties: XmpFields, before: XmpFields): boolean {
	return [...properties.keys()].some((key) => xmpName(key).namespace === NAMESPACE.crs && !MARKS.has(key) && !before.has(key))
}

/** Sets the property to the node, or removes it. */
function restore(properties: Map<string, XmpNode>, key: string, node: XmpNode | undefined) {
	if (node === undefined) {
		properties.delete(key)
	} else {
		properties.set(key, node)
	}
}

/** Whether both are missing or hold the same. */
function isSame(left: XmpNode | undefined, right: XmpNode | undefined): boolean {
	return left === undefined || right === undefined ? left === right : sameNode(left, right)
}
