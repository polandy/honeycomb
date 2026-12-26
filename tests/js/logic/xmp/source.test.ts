// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { localOf, marginAt, prefixOf, scanXml, scopeOf } from '../../../../src/logic/xmp/source.ts'

describe('scanXml', () => {
	// spec: XMP-001.33
	it('records the offsets of elements and attributes and skips comments, CDATA and instructions', () => {
		const source = '<?xml version="1.0"?><!-- c --><a:r xmlns:a=\'u\' a:x="1" ><a:c/><!-- <a:no/> --><a:d><![CDATA[<a:no/>]]></a:d></a:r>'

		const root = scanXml(source)

		expect(root.name).toBe('a:r')
		expect(root.attributes.map(({ name, value, quote }) => [name, value, quote])).toEqual([['xmlns:a', 'u', '\''], ['a:x', '1', '"']])
		expect(source.slice(root.tagClose, root.contentStart)).toBe('>')
		expect(root.children.map((child) => [child.name, child.selfClosing, source.slice(child.start, child.end)])).toEqual([['a:c', true, '<a:c/>'], ['a:d', false, '<a:d><![CDATA[<a:no/>]]></a:d>']])
		expect(source.slice(root.end)).toBe('')
	})
})

describe('scopeOf', () => {
	// spec: XMP-001.33
	it('resolves character and entity references in namespace URIs, the innermost binding winning', () => {
		const root = scanXml('<a xmlns:p="outer" xmlns:q="x&amp;y&#47;&#x2F;&lt;&gt;&quot;&apos;&unknown;"><b xmlns:p="inner"/></a>')

		const scope = scopeOf([root, root.children[0] as never])

		expect(scope).toEqual(new Map([['p', 'inner'], ['q', 'x&y//<>"\'&unknown;']]))
	})

	// spec: XMP-001.41
	it('gives the default namespace under the empty prefix, the innermost winning', () => {
		const root = scanXml('<a xmlns="outer"><b xmlns="inner"/></a>')

		expect([scopeOf([root]), scopeOf([root, root.children[0] as never])]).toEqual([new Map([['', 'outer']]), new Map([['', 'inner']])])
	})
})

describe('names and margins', () => {
	// spec: XMP-001.33
	it.each([['xmp:Rating', 'xmp', 'Rating'], ['about', '', 'about']])('splits %s', (name, prefix, local) => {
		expect([prefixOf(name), localOf(name)]).toEqual([prefix, local])
	})

	// spec: XMP-001.33
	it.each([['a\n  <b/>', 4, '  '], ['<a>', 1, ''], ['a\n x<b/>', 4, '']])('gives the margin of %j at %i', (source, offset, margin) => {
		expect(marginAt(source, offset)).toBe(margin)
	})
})
