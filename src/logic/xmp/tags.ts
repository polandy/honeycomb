// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Tag, TagChange } from '../tag.ts'
import type { XmpNode, XmpPacket } from './model.ts'

import { changedTags, HIERARCHY_SEPARATOR, leafOf, sortedTags, TAG_SEPARATOR } from '../tag.ts'
import { EMPTY_PACKET, NAMESPACE, textNode, xmpKey } from './model.ts'

/** The tags every sidecar of a picture gets, and the removed tags whose leaves leave `dc:subject`. */
export interface TagWrite {
	readonly tags: readonly Tag[]
	readonly removed: readonly Tag[]
}

/** The tag fields honeycomb reads and writes (`docs/dev/07-tags.md` Reading). */
export const TAG_FIELD = {
	tagsList: xmpKey(NAMESPACE.digiKam, 'TagsList'),
	lastKeyword: xmpKey(NAMESPACE.microsoftPhoto, 'LastKeywordXMP'),
	hierarchicalSubject: xmpKey(NAMESPACE.lr, 'hierarchicalSubject'),
	catalogSets: xmpKey(NAMESPACE.mediapro, 'CatalogSets'),
	subject: xmpKey(NAMESPACE.dc, 'subject'),
} as const

/** digiKam's ACDSee copy: ACDSee XML honeycomb cannot write, so a write removes it. */
const ACDSEE_CATEGORIES = xmpKey(NAMESPACE.acdsee, 'categories')

/** Stands for a separator a field cannot hold inside a name, as digiKam reads it. */
const ESCAPED_SEPARATOR = '\\'

/** How each field splits an item into names; `dc:subject` holds one name per item. */
const READ_ORDER: readonly { readonly key: string, readonly separator: string | null }[] = [
	{ key: TAG_FIELD.tagsList, separator: TAG_SEPARATOR },
	{ key: TAG_FIELD.lastKeyword, separator: TAG_SEPARATOR },
	{ key: TAG_FIELD.hierarchicalSubject, separator: HIERARCHY_SEPARATOR },
	{ key: TAG_FIELD.catalogSets, separator: HIERARCHY_SEPARATOR },
	{ key: TAG_FIELD.subject, separator: null },
]

/** The tags of a sidecar's first tag field that holds one, sorted (XMP-004). */
export function sidecarTags(packet: XmpPacket): readonly Tag[] {
	for (const { key, separator } of READ_ORDER) {
		const tags = itemTexts(packet.properties.get(key)).map((item) => tagOfItem(item, separator)).filter((tag) => tag !== null)
		if (tags.length > 0) {
			return sortedTags(tags)
		}
	}
	return []
}

/** The union of the tags of every source of a picture, sorted (D2). */
export function pictureTags(sources: readonly XmpPacket[]): readonly Tag[] {
	return sortedTags(sources.flatMap(sidecarTags))
}

/** The change applied to the sources as they are now, to be written to each sidecar. */
export function tagWrite(sources: readonly XmpPacket[], change: TagChange): TagWrite {
	return { tags: changedTags(pictureTags(sources), change), removed: change.removed }
}

/** Sets the tag fields to the write, keeps digiKam's copies in step and every other property (`docs/dev/07-tags.md` Writing). */
export function mergeTags(packet: XmpPacket, write: TagWrite): XmpPacket {
	const properties = new Map(packet.properties)
	const set = (key: string, node: XmpNode | null): void => {
		if (node === null) {
			properties.delete(key)
		} else {
			properties.set(key, node)
		}
	}
	const paths = write.tags.length === 0 ? null : write.tags
	set(TAG_FIELD.tagsList, paths && arrayOf('Seq', paths))
	const hierarchy = paths && paths.map((tag) => tag.replaceAll(TAG_SEPARATOR, HIERARCHY_SEPARATOR))
	set(TAG_FIELD.hierarchicalSubject, hierarchy && arrayOf('Bag', hierarchy))
	for (const [field, copy] of [[TAG_FIELD.lastKeyword, paths], [TAG_FIELD.catalogSets, hierarchy]] as const) {
		if (properties.has(field)) {
			set(field, copy && arrayOf('Bag', copy))
		}
	}
	properties.delete(ACDSEE_CATEGORIES)
	set(TAG_FIELD.subject, subjectOf(packet.properties.get(TAG_FIELD.subject), write))
	return { ...packet, properties }
}

/** `dc:subject`: the keywords there that are not only the leaf of a removed tag, each once, then the missing leaves (D9). */
function subjectOf(existing: XmpNode | undefined, write: TagWrite): XmpNode | null {
	const leaves = new Set(write.tags.map(leafOf))
	const removedLeaves = new Set(write.removed.map(leafOf).filter((leaf) => !leaves.has(leaf)))
	const present = new Set<string>()
	const kept = itemNodes(existing).filter((item) => {
		if (item.value.kind !== 'text') {
			return true
		}
		const keyword = item.value.text.trim()
		const keep = !removedLeaves.has(keyword) && !present.has(keyword)
		present.add(keyword)
		return keep
	})
	const added = [...leaves].filter((leaf) => !present.has(leaf)).map((leaf) => textNode(leaf))
	return keywordBag([...kept, ...added], existing?.qualifiers ?? EMPTY_PACKET.properties)
}

/** The `dc:subject` keywords of the packets in one list, or null without any. */
export function keywordsOf(packets: readonly XmpPacket[]): XmpNode | null {
	const items = packets.flatMap(({ properties }) => itemNodes(properties.get(TAG_FIELD.subject)))
	return keywordBag(items, EMPTY_PACKET.properties)
}

/** The keywords as `dc:subject`, or null without any. */
function keywordBag(items: readonly XmpNode[], qualifiers: XmpNode['qualifiers']): XmpNode | null {
	return items.length === 0 ? null : { value: { kind: 'array', array: 'Bag', items }, qualifiers }
}

/** The items of an array field, or the field itself when it is one text. */
function itemNodes(node: XmpNode | undefined): readonly XmpNode[] {
	if (node === undefined) {
		return []
	}
	return node.value.kind === 'array' ? node.value.items : [node]
}

/** The texts of a field's items; an item that is not text is skipped. */
function itemTexts(node: XmpNode | undefined): string[] {
	return itemNodes(node).flatMap((item) => (item.value.kind === 'text' ? [item.value.text] : []))
}

/** The tag an item names: split at the field's separator, other separators read as `\`, empty names dropped. */
function tagOfItem(item: string, separator: string | null): Tag | null {
	const names = separator === null ? [item] : item.split(separator)
	const tag = names
		.map((name) => name.replaceAll(TAG_SEPARATOR, ESCAPED_SEPARATOR).replaceAll(HIERARCHY_SEPARATOR, ESCAPED_SEPARATOR).trim())
		.filter((name) => name !== '')
		.join(TAG_SEPARATOR)
	return tag === '' ? null : tag
}

/** An array of simple values. */
function arrayOf(array: 'Seq' | 'Bag', texts: readonly string[]): XmpNode {
	return { value: { kind: 'array', array, items: texts.map((text) => textNode(text)) }, qualifiers: EMPTY_PACKET.properties }
}
