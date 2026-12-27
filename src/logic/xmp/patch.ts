// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { XmpFields, XmpNode, XmpPacket } from './model.ts'
import type { SourceAttribute, SourceElement } from './source.ts'

import { NAMESPACE, PREFERRED_PREFIXES, xmpName } from './model.ts'
import { escapeAttribute, serializeProperty } from './serialize.ts'
import { DECLARATION, localOf, marginAt, prefixOf, scanXml, scopeOf } from './source.ts'

/** A replacement of the text between two offsets. */
interface Edit {
	readonly start: number
	readonly end: number
	readonly text: string
}

/** A property found in a description, as an attribute or a child element. */
type Occurrence = { readonly description: Description, readonly attribute: SourceAttribute } | { readonly description: Description, readonly element: SourceElement }

/** A top-level `rdf:Description` with the prefixes in scope on it. */
interface Description {
	readonly element: SourceElement
	readonly scope: ReadonlyMap<string, string>
	readonly parentMargin: string
}

const FALLBACK_PREFIX = 'ns'
const FALLBACK_UNIT = ' '
const RDF_PREFIX = 'rdf'
/** Prefixes XML keeps for itself (Namespaces in XML 1.0, section 3). */
const RESERVED_PREFIX = /^xml/i

/** The sidecar's text with only the top-level properties that differ between the packets rewritten, each in the form the file gives it; null when the file's layout cannot be patched (ADR 0089). A declaration nothing uses any more goes with its last property, except of the `declared` namespaces. */
export function patchXmp(bytes: Uint8Array, before: XmpPacket, after: XmpPacket, declared: ReadonlySet<string> = new Set()): Uint8Array | null {
	let source = textOf(bytes)
	const removed = new Set<string>()
	for (const key of new Set([...before.properties.keys(), ...after.properties.keys()])) {
		const old = before.properties.get(key)
		const node = after.properties.get(key) ?? null
		if (old !== undefined && node !== null && sameNode(old, node)) {
			continue
		}
		const edits = propertyEdits(source, key, node, after.prefixes)
		if (edits === null) {
			return null
		}
		source = applied(source, edits)
		const { namespace } = xmpName(key)
		if (node === null && !declared.has(namespace)) {
			removed.add(namespace)
		}
	}
	for (const namespace of removed) {
		source = applied(source, unusedDeclarations(source, namespace))
	}
	return new TextEncoder().encode(source)
}

/** The namespaces the sidecar's top-level descriptions declare, used or not. */
export function declaredNamespaces(bytes: Uint8Array): ReadonlySet<string> {
	return new Set(descriptionsOf(textOf(bytes)).flatMap(({ element }) => element.attributes.filter(({ name }) => name.startsWith(DECLARATION)).map(({ value }) => value)))
}

/** The sidecar's text, a byte order mark kept. */
function textOf(bytes: Uint8Array): string {
	return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
}

/** Whether two nodes hold the same value and qualifiers; struct fields and qualifiers in any order. */
export function sameNode(left: XmpNode, right: XmpNode): boolean {
	if (!sameFields(left.qualifiers, right.qualifiers)) {
		return false
	}
	const [one, other] = [left.value, right.value]
	switch (one.kind) {
		case 'text':
			return other.kind === 'text' && one.text === other.text
		case 'uri':
			return other.kind === 'uri' && one.uri === other.uri
		case 'struct':
			return other.kind === 'struct' && sameFields(one.fields, other.fields)
		case 'array':
			return other.kind === 'array' && one.array === other.array && sameItems(one.items, other.items)
	}
}

/** Whether two item lists hold the same nodes in the same order. */
function sameItems(left: readonly XmpNode[], right: readonly XmpNode[]): boolean {
	const [first, ...rest] = left
	const [twin, ...others] = right
	return first === undefined || twin === undefined ? first === twin : sameNode(first, twin) && sameItems(rest, others)
}

/** Whether two field maps hold the same keys with the same nodes. */
function sameFields(left: XmpFields, right: XmpFields): boolean {
	return left.size === right.size && [...left].every(([key, node]) => {
		const twin = right.get(key)
		return twin !== undefined && sameNode(node, twin)
	})
}

/** The edits that set one property to the node, or remove it for null; null when it stands more than once or `rdf` names another namespace. */
function propertyEdits(source: string, key: string, node: XmpNode | null, filePrefixes: ReadonlyMap<string, string>): Edit[] | null {
	const descriptions = descriptionsOf(source)
	const [first] = descriptions
	const found = descriptions.flatMap((description) => occurrences(description, key))
	if (first === undefined || found.length > 1 || descriptions.some(({ scope }) => scope.get(RDF_PREFIX) !== NAMESPACE.rdf)) {
		return null
	}
	const [occurrence] = found
	if (occurrence === undefined) {
		return node === null ? [] : inserted(source, targetOf(descriptions, key) ?? first, key, node, filePrefixes)
	}
	const { description } = occurrence
	const simple = node !== null && isSimpleText(node) ? node.value.text : null
	if ('attribute' in occurrence) {
		const { attribute } = occurrence
		if (node === null || simple !== null) {
			return [simple === null ? { start: attribute.start, end: attribute.end, text: '' } : { start: attribute.valueStart, end: attribute.valueEnd, text: escapeAttribute(simple, attribute.quote) }]
		}
		return [...inserted(source, description, key, node, filePrefixes), { start: attribute.start, end: attribute.end, text: '' }]
	}
	const target = occurrence.element
	if (node === null) {
		return [{ start: leadingSpaceStart(source, description.element, target), end: target.end, text: '' }]
	}
	const prefixes = prefixesFor(source, description, key, node, filePrefixes)
	const margin = marginAt(source, target.start)
	const prefix = prefixOf(target.name)
	// The rewritten element drops its own declarations, so its prefix counts only as the description binds it.
	const name = prefix !== '' && description.scope.get(prefix) === xmpName(key).namespace ? target.name : prefixes.name
	return [{ start: target.start, end: target.end, text: serializeProperty(name, node, margin, unitOf(source, description), prefixes.chosen) }, ...prefixes.declarations]
}

/** The edits that add a property missing from the file: an attribute where the description has some or no children, else an element after its last child. */
function inserted(source: string, description: Description, key: string, node: XmpNode, filePrefixes: ReadonlyMap<string, string>): Edit[] {
	const prefixes = prefixesFor(source, description, key, node, filePrefixes)
	const { element } = description
	const { name } = prefixes
	const properties = element.attributes.filter((attribute) => isPropertyAttribute(attribute.name))
	if (isSimpleText(node) && (properties.length > 0 || element.children.length === 0)) {
		const last = element.attributes.at(-1)
		const at = last?.end ?? element.nameEnd
		return [...prefixes.declarations, { start: at, end: at, text: `${spaceBefore(source, last)}${name}="${escapeAttribute(node.value.text)}"` }]
	}
	const unit = unitOf(source, description)
	const lastChild = element.children.at(-1)
	if (lastChild !== undefined) {
		const space = source.slice(leadingSpaceStart(source, element, lastChild), lastChild.start)
		const text = serializeProperty(name, node, marginAt(source, lastChild.start), unit, prefixes.chosen)
		return [...prefixes.declarations, { start: lastChild.end, end: lastChild.end, text: `${space}${text}` }]
	}
	const margin = marginAt(source, element.start)
	const body = `\n${margin}${unit}${serializeProperty(name, node, `${margin}${unit}`, unit, prefixes.chosen)}\n${margin}`
	const edit = element.selfClosing
		? { start: element.tagClose, end: element.end, text: `>${body}</${element.name}>` }
		: { start: element.contentStart, end: element.contentEnd, text: body }
	return [...prefixes.declarations, edit]
}

/** The prefix of every namespace the property uses, with the declarations to add to the description. */
function prefixesFor(source: string, description: Description, key: string, node: XmpNode, filePrefixes: ReadonlyMap<string, string>): { name: string, chosen: Map<string, string>, declarations: Edit[] } {
	const { scope, element } = description
	const { namespace: own, local } = xmpName(key)
	const namespaces = new Set<string>()
	collectNamespaces(node, namespaces)
	namespaces.delete(NAMESPACE.xml)
	const bound = new Map([...scope].filter(([prefix]) => prefix !== '').map(([prefix, namespace]) => [namespace, prefix]))
	const taken = new Set(scope.keys())
	const declarations: Edit[] = []
	const last = [...element.attributes].reverse().find((attribute) => attribute.name.startsWith(DECLARATION))
	const at = last?.end ?? element.nameEnd
	const prefixFor = (namespace: string): string => {
		const prefix = bound.get(namespace)
		if (prefix !== undefined) {
			return prefix
		}
		const preferred = PREFERRED_PREFIXES.get(namespace) ?? filePrefixes.get(namespace) ?? FALLBACK_PREFIX
		const wanted = RESERVED_PREFIX.test(preferred) ? FALLBACK_PREFIX : preferred
		let fresh = wanted
		for (let number = 1; taken.has(fresh); number++) {
			fresh = `${wanted}${number}`
		}
		taken.add(fresh)
		bound.set(namespace, fresh)
		declarations.push({ start: at, end: at, text: `${spaceBefore(source, last ?? element.attributes[0])}xmlns:${fresh}="${escapeAttribute(namespace)}"` })
		return fresh
	}
	const name = `${prefixFor(own)}:${local}`
	const chosen = new Map([own, ...namespaces].map((namespace) => [namespace, prefixFor(namespace)]))
	return { name, chosen, declarations }
}

/** The namespaces of a node's qualifiers, struct fields and items. */
function collectNamespaces(node: XmpNode, namespaces: Set<string>): void {
	const fields = node.value.kind === 'struct' ? [...node.value.fields, ...node.qualifiers] : [...node.qualifiers]
	for (const [key, field] of fields) {
		namespaces.add(xmpName(key).namespace)
		collectNamespaces(field, namespaces)
	}
	if (node.value.kind === 'array') {
		node.value.items.forEach((item) => collectNamespaces(item, namespaces))
	}
}

/** The declarations of the namespace on top-level descriptions whose prefix nothing in them uses any more. */
function unusedDeclarations(source: string, namespace: string): Edit[] {
	return descriptionsOf(source).flatMap(({ element }) => element.attributes
		.filter((attribute) => attribute.name.startsWith(DECLARATION) && attribute.value === namespace && !usesPrefix(element, attribute.name.slice(DECLARATION.length)))
		.map((attribute) => ({ start: attribute.start, end: attribute.end, text: '' })))
}

/** Whether the element or anything in it names the prefix. */
function usesPrefix(element: SourceElement, prefix: string): boolean {
	return prefixOf(element.name) === prefix
		|| element.attributes.some((attribute) => prefixOf(attribute.name) === prefix)
		|| element.children.some((child) => usesPrefix(child, prefix))
}

/** The `rdf:Description` elements under `rdf:RDF`, the root or its child, with their scopes. */
function descriptionsOf(source: string): Description[] {
	const root = scanXml(source)
	const child = root.children.find((element) => isRdf(element, scopeOf([root, element]), 'RDF'))
	const [rdf, path] = child === undefined ? [root, [root]] : [child, [root, child]]
	return rdf.children.map((element) => ({ element, scope: scopeOf([...path, element]), parentMargin: marginAt(source, rdf.start) }))
		.filter(({ element, scope }) => isRdf(element, scope, 'Description'))
}

/** Whether the element is `rdf:<local>` in its scope. */
function isRdf(element: SourceElement, scope: ReadonlyMap<string, string>, local: string): boolean {
	return localOf(element.name) === local && scope.get(prefixOf(element.name)) === NAMESPACE.rdf
}

/** Where the property stands in a description, as attribute or as child element. */
function occurrences(description: Description, key: string): Occurrence[] {
	const { namespace, local } = xmpName(key)
	const { attributes, children } = heldIn(description, namespace)
	return [
		...attributes.filter(({ name }) => localOf(name) === local).map((attribute) => ({ description, attribute })),
		...children.filter(({ name }) => localOf(name) === local).map((element) => ({ description, element })),
	]
}

/** The property attributes and the child elements of a description in the namespace; a child's own declarations count for its name. */
function heldIn({ element, scope }: Description, namespace: string): { readonly attributes: readonly SourceAttribute[], readonly children: readonly SourceElement[] } {
	return {
		attributes: element.attributes.filter(({ name }) => isPropertyAttribute(name) && scope.get(prefixOf(name)) === namespace),
		children: element.children.filter((child) => new Map([...scope, ...scopeOf([child])]).get(prefixOf(child.name)) === namespace),
	}
}

/** The description holding a property of the key's namespace, which a new property joins. */
function targetOf(descriptions: readonly Description[], key: string): Description | undefined {
	const { namespace } = xmpName(key)
	return descriptions.find((description) => {
		const { attributes, children } = heldIn(description, namespace)
		return attributes.length + children.length > 0
	})
}

/** Whether an attribute of a description is a property, not a declaration, `rdf:` or `xml:` attribute. */
function isPropertyAttribute(name: string): boolean {
	const prefix = prefixOf(name)
	return prefix !== '' && prefix !== 'xmlns' && prefix !== RDF_PREFIX && prefix !== 'xml'
}

/** Where the white space before a child starts, right after the content before it. */
function leadingSpaceStart(source: string, parent: SourceElement, child: SourceElement): number {
	return parent.contentStart + source.slice(parent.contentStart, child.start).trimEnd().length
}

/** The white space before an attribute, a single space when there is none to copy. */
function spaceBefore(source: string, attribute: SourceAttribute | undefined): string {
	const name = attribute === undefined ? '' : source.slice(attribute.start, attribute.valueStart)
	const space = name.slice(0, name.length - name.trimStart().length)
	return space === '' ? ' ' : space
}

/** The indent one level adds in the file: a child's margin past the description's, else the description's past `rdf:RDF`'s. */
function unitOf(source: string, { element, parentMargin }: Description): string {
	const margin = marginAt(source, element.start)
	const child = element.children[0]
	const [inner, outer] = child === undefined ? [margin, parentMargin] : [marginAt(source, child.start), margin]
	return inner.length > outer.length && inner.startsWith(outer) ? inner.slice(outer.length) : FALLBACK_UNIT
}

/** The text with the edits applied, last first; edits at one offset land in list order. */
function applied(source: string, edits: readonly Edit[]): string {
	return edits.map((edit, index) => ({ edit, index }))
		.sort((left, right) => right.edit.start - left.edit.start || right.index - left.index)
		.reduce((text, { edit }) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source)
}

/** Whether a node is plain text without qualifiers. */
function isSimpleText(node: XmpNode): node is XmpNode & { readonly value: { readonly kind: 'text', readonly text: string } } {
	return node.value.kind === 'text' && node.qualifiers.size === 0
}
