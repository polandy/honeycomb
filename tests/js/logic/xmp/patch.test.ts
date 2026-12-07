// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Element } from '@xmldom/xmldom'
import type { Flag } from '../../../../src/logic/decision.ts'

import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import { sidecarDecision } from '../../../../src/logic/xmp/decision.ts'
import { writeSidecar } from '../../../../src/logic/xmp/merge.ts'
import { NAMESPACE, xmpKey } from '../../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { patchXmp, sameNode } from '../../../../src/logic/xmp/patch.ts'
import { CANONICAL_TIME, fixtureBytes, key, seq, text } from './xmp-builders.ts'

/** The flag properties a flag write owns, as namespace and name. */
const OWNED = [[NAMESPACE.digiKam, 'PickLabel'], [NAMESPACE.xmpDM, 'pick'], [NAMESPACE.xmpDM, 'good']] as const

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'

/** Each sidecar, the flag it states, and a flag written into it. */
const SIDECARS = [
	['corpus/darktable-history.xmp', 'unflagged', 'picked'],
	['digikam.xmp', 'picked', 'rejected'],
	['lightroom.xmp', 'rejected', 'picked'],
	['forms/elements.xmp', 'unflagged', 'picked'],
] as const

const decoder = new TextDecoder()

/** The sidecar's bytes after a flag write. */
function flagged(bytes: Uint8Array, flag: Flag): Uint8Array {
	return writeSidecar(bytes, { flag }, false, CANONICAL_TIME)
}

/** The Description element of a parsed sidecar. */
function descriptionOf(text: string): Element {
	return new DOMParser().parseFromString(text, 'text/xml').getElementsByTagNameNS(RDF, 'Description')[0] as Element
}

/** The form an owned property takes in the Description: an attribute, an element or none. */
function formOf(description: Element, [namespace, local]: readonly [string, string]): string {
	if (description.hasAttributeNS(namespace, local)) {
		return 'attribute'
	}
	return description.getElementsByTagNameNS(namespace, local).length > 0 ? 'element' : 'none'
}

/** The XML tree without the owned properties, the declarations `kept` lacks and white space between elements. */
function treeWithoutOwned(text: string, kept: Element): string {
	const description = descriptionOf(text)
	for (const [namespace, local] of OWNED) {
		description.removeAttributeNS(namespace, local)
		for (const element of [...description.getElementsByTagNameNS(namespace, local)]) {
			description.removeChild(element)
		}
	}
	for (const attribute of [...description.attributes]) {
		if (attribute.name.startsWith('xmlns:') && !kept.hasAttribute(attribute.name)) {
			description.removeAttribute(attribute.name)
		}
	}
	for (const node of [...description.childNodes]) {
		if (node.nodeType === node.TEXT_NODE && node.nodeValue?.trim() === '') {
			description.removeChild(node)
		}
	}
	return new XMLSerializer().serializeToString(description.ownerDocument as never)
}

/** How often the text names the property. */
function countOf(text: string, qualified: string): number {
	return text.split(qualified).length - 1
}

/** A sidecar with the Description's opening tag and content given. */
function sidecar(description: string): Uint8Array {
	return new TextEncoder().encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="${RDF}">\n${description}\n </rdf:RDF>\n</x:xmpmeta>\n`)
}

describe('writeSidecar: an existing sidecar patched in place', () => {
	// spec: XMP-001.33
	it.each(SIDECARS.slice(0, 3))('changes only the flag properties of %s', (name, stated, flag) => {
		const original = decoder.decode(fixtureBytes(name))

		const written = decoder.decode(flagged(fixtureBytes(name), flag))

		const before = descriptionOf(original)
		const after = descriptionOf(written)
		expect(sidecarDecision(readXmp(fixtureBytes(name)), false).flag).toBe(stated)
		expect(sidecarDecision(readXmp(new TextEncoder().encode(written)), false).flag).toBe(flag)
		expect(written).not.toBe(original)
		expect(treeWithoutOwned(written, before)).toBe(treeWithoutOwned(original, before))
		for (const property of OWNED) {
			if (formOf(before, property) !== 'none') {
				expect(formOf(after, property)).toBe(formOf(before, property))
			}
		}
		expect(written.split('\n')[0]).toBe(original.split('\n')[0])
		expect(written.trimEnd().split('\n').at(-1)).toBe(original.trimEnd().split('\n').at(-1))
		expect(countOf(written, 'MetadataDate')).toBe(countOf(original, 'MetadataDate'))
		expect(countOf(written, 'ColorLabel')).toBe(countOf(original, 'ColorLabel'))
	})

	// spec: XMP-001.33
	it('writes a property new to an attribute Description as an attribute and to an element Description as an element', () => {
		const attributes = descriptionOf(decoder.decode(flagged(fixtureBytes('corpus/darktable-history.xmp'), 'picked')))
		const elements = descriptionOf(decoder.decode(flagged(fixtureBytes('forms/elements.xmp'), 'picked')))

		expect(OWNED.map((property) => formOf(attributes, property))).toEqual(['attribute', 'attribute', 'attribute'])
		expect(OWNED.map((property) => formOf(elements, property))).toEqual(['element', 'element', 'element'])
	})

	// spec: XMP-001.34
	it.each(SIDECARS)('gives the original bytes of %s back when the flag is undone', (name, stated, flag) => {
		const original = fixtureBytes(name)

		const undone = flagged(flagged(original, flag), stated)

		expect(decoder.decode(undone)).toBe(decoder.decode(original))
		expect(undone).toEqual(original)
	})

	// spec: XMP-001.34
	it.each(SIDECARS)('gives the same bytes of %s when the flag it states is written', (name, stated) => {
		const original = fixtureBytes(name)

		expect(flagged(original, stated)).toEqual(original)
	})

	// spec: XMP-001.33
	it('keeps a self-closing Description self-closing and its attributes in order', () => {
		const written = decoder.decode(flagged(fixtureBytes('lightroom-no-flag.xmp'), 'picked'))

		expect(written).toContain('   xmp:Rating="2.5"\n   xmp:Label="To print"\n   digiKam:PickLabel="3"\n   xmpDM:pick="1"\n   xmpDM:good="True"/>')
		expect(written).toContain('    xmlns:xmp="http://ns.adobe.com/xap/1.0/"\n    xmlns:digiKam="http://www.digikam.org/ns/1.0/"\n    xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"\n')
	})

	// spec: XMP-001.33
	it('keeps single quotes, comments and CDATA as they stand', () => {
		const original = sidecar(`  <!-- picked in the field --><rdf:Description rdf:about='' xmlns:xmp='http://ns.adobe.com/xap/1.0/' xmlns:xmpDM='${NAMESPACE.xmpDM}' xmpDM:pick='1'>\n   <xmp:Nickname><![CDATA[<raw>]]></xmp:Nickname>\n  </rdf:Description>`)

		const written = decoder.decode(flagged(original, 'rejected'))

		expect(written).toBe(decoder.decode(original).replace('xmpDM:pick=\'1\'', 'xmpDM:pick=\'-1\''))
	})

	// spec: XMP-001.33
	it('writes a value with a quote as an entity of the quote the attribute uses', () => {
		const original = sidecar('  <rdf:Description rdf:about=\'\' xmlns:xmp=\'http://ns.adobe.com/xap/1.0/\' xmp:Rating=\'2\' xmp:Label=\'it&apos;s\'/>')

		const written = decoder.decode(writeSidecar(original, { colourLabel: 'red' }, false, CANONICAL_TIME))

		expect(written).toContain('xmp:Label=\'Red\'')
		expect(sidecarDecision(readXmp(new TextEncoder().encode(written)), false).colourLabel).toBe('red')
	})

	// spec: XMP-001.33
	it('writes a property that is no simple value into an attribute Description as an element', () => {
		const original = sidecar('  <rdf:Description rdf:about=""\n    xmlns:darktable="http://darktable.sf.net/"\n   darktable:xmp_version="5"/>')

		const written = decoder.decode(writeSidecar(original, { colourLabel: 'green' }, false, CANONICAL_TIME))

		expect(written).toContain('   darktable:xmp_version="5"\n   digiKam:ColorLabel="4">\n   <darktable:colorlabels>\n    <rdf:Seq>\n     <rdf:li>2</rdf:li>\n    </rdf:Seq>\n   </darktable:colorlabels>\n  </rdf:Description>')
		expect(written).not.toContain('MetadataDate')
	})

	// spec: XMP-001.33
	it('drops the namespace declaration it added when the property that needed it is removed again', () => {
		const original = fixtureBytes('corpus/darktable-history.xmp')

		const undone = decoder.decode(flagged(flagged(original, 'rejected'), 'unflagged'))

		expect(undone).not.toContain('xmlns:digiKam')
		expect(undone).not.toContain('xmlns:xmpDM')
	})
})

describe('writeSidecar: Descriptions of every shape', () => {
	// spec: XMP-001.35
	it('writes the whole set as attributes into a bare rdf:RDF whose Description has no attributes', () => {
		const original = new TextEncoder().encode(`<rdf:RDF xmlns:rdf="${RDF}"><rdf:Description></rdf:Description></rdf:RDF>`)

		const written = decoder.decode(flagged(original, 'picked'))

		expect(written).toBe(`<rdf:RDF xmlns:rdf="${RDF}"><rdf:Description xmlns:xmp="${NAMESPACE.xmp}" xmlns:digiKam="${NAMESPACE.digiKam}" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmp:Rating="0" digiKam:PickLabel="3" xmpDM:pick="1" xmpDM:good="True" digiKam:ColorLabel="0"></rdf:Description></rdf:RDF>`)
	})

	// spec: XMP-001.33
	it('fills an empty Description that is not self-closing', () => {
		const original = sidecar('  <rdf:Description rdf:about="" xmlns:darktable="http://darktable.sf.net/" darktable:xmp_version="5"></rdf:Description>')

		const written = decoder.decode(writeSidecar(original, { colourLabel: 'green' }, false, CANONICAL_TIME))

		expect(written).toContain('darktable:xmp_version="5" digiKam:ColorLabel="4">\n   <darktable:colorlabels>\n    <rdf:Seq>\n     <rdf:li>2</rdf:li>\n    </rdf:Seq>\n   </darktable:colorlabels>\n  </rdf:Description>')
	})

	// spec: XMP-001.33
	it('writes elements on the line of a Description kept on one line', () => {
		const original = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about="" xmlns:xmp="${NAMESPACE.xmp}"><xmp:Rating>2</xmp:Rating></rdf:Description></rdf:RDF></x:xmpmeta>`

		const written = decoder.decode(flagged(new TextEncoder().encode(original), 'picked'))

		expect(written).toBe(original
			.replace(`xmlns:xmp="${NAMESPACE.xmp}"`, `xmlns:xmp="${NAMESPACE.xmp}" xmlns:digiKam="${NAMESPACE.digiKam}" xmlns:xmpDM="${NAMESPACE.xmpDM}"`)
			.replace('</xmp:Rating>', '</xmp:Rating><digiKam:PickLabel>3</digiKam:PickLabel><xmpDM:pick>1</xmpDM:pick><xmpDM:good>True</xmpDM:good>'))
	})

	// spec: XMP-001.33
	it('removes an element with its line and keeps the comment before it', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}">\n   <!-- set in the field -->\n   <xmpDM:pick>1</xmpDM:pick>\n  </rdf:Description>`)

		const written = decoder.decode(flagged(original, 'unflagged'))

		expect(written).toBe(decoder.decode(sidecar('  <rdf:Description rdf:about="">\n   <!-- set in the field -->\n  </rdf:Description>')))
	})
})

describe('patchXmp', () => {
	const TAKEN = 'http://example.org/taken/'

	// spec: XMP-001.33
	it('turns an attribute into an element and declares new namespaces under free prefixes', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" xmlns:ns="${TAKEN}" xmlns:xmp="${NAMESPACE.xmp}" xmp:Label="Red" ns:a="1"/>`)
		const before = readXmp(original)
		const struct = { value: { kind: 'struct', fields: new Map([[xmpKey('http://example.org/two/', 'c'), text('x')]]) }, qualifiers: new Map() } as const
		const after = { ...before, properties: new Map(before.properties).set(key('xmp:Label'), seq(['Red'])).set(xmpKey('http://example.org/one/', 'b'), struct), prefixes: new Map([['http://example.org/one/', 'one']]) }

		const written = decoder.decode(patchXmp(original, before, after) as Uint8Array)

		expect(written).toBe(decoder.decode(sidecar(`  <rdf:Description rdf:about="" xmlns:ns="${TAKEN}" xmlns:xmp="${NAMESPACE.xmp}" xmlns:one="http://example.org/one/" xmlns:ns1="http://example.org/two/" ns:a="1">\n   <xmp:Label>\n    <rdf:Seq>\n     <rdf:li>Red</rdf:li>\n    </rdf:Seq>\n   </xmp:Label>\n   <one:b rdf:parseType="Resource">\n    <ns1:c>x</ns1:c>\n   </one:b>\n  </rdf:Description>`)))
	})

	// spec: XMP-001.34
	it('leaves the bytes alone when a property to remove is not in the file', () => {
		const original = fixtureBytes('lightroom.xmp')
		const after = readXmp(original)
		const before = { ...after, properties: new Map(after.properties).set(xmpKey(TAKEN, 'gone'), text('1')) }

		expect(patchXmp(original, before, after)).toEqual(original)
	})
})

describe('sameNode', () => {
	const struct = (value: string) => ({ value: { kind: 'struct', fields: new Map([[key('xmp:Label'), text(value)]]) }, qualifiers: new Map() }) as const
	const uri = (value: string) => ({ value: { kind: 'uri', uri: value }, qualifiers: new Map() }) as const

	// spec: XMP-001.34
	it.each([
		['equal texts', text('1'), text('1'), true],
		['other texts', text('1'), text('2'), false],
		['other qualifiers', text('1', new Map([[key('xmp:Label'), text('a')]])), text('1'), false],
		['other kinds', text('1'), seq(['1']), false],
		['equal URIs', uri('a'), uri('a'), true],
		['other URIs', uri('a'), uri('b'), false],
		['equal structs', struct('a'), struct('a'), true],
		['other structs', struct('a'), struct('b'), false],
		['equal arrays', seq(['1', '2']), seq(['1', '2']), true],
		['arrays of other lengths', seq(['1']), seq(['1', '2']), false],
		['arrays of other items', seq(['1', '2']), seq(['1', '3']), false],
	])('compares %s', (_case, left, right, same) => {
		expect(sameNode(left, right)).toBe(same)
	})
})

describe('writeSidecar: a layout that cannot be patched', () => {
	// spec: XMP-001.36
	it.each([
		['the RDF namespace under another prefix', `<x:xmpmeta xmlns:x="adobe:ns:meta/"><r:RDF xmlns:r="${RDF}"><r:Description r:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="2"/></r:RDF></x:xmpmeta>`],
		['a flag property stated twice', `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:pick="1"/><rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:pick="1"/></rdf:RDF></x:xmpmeta>`],
		['no Description', `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"/></x:xmpmeta>`],
	])('writes a sidecar with %s in the canonical form', (_case, text) => {
		const written = flagged(new TextEncoder().encode(text), 'rejected')

		expect(decoder.decode(written)).toContain('<xmp:MetadataDate>2026-11-08T14:03:12+01:00</xmp:MetadataDate>')
		expect(decoder.decode(written)).toContain('<rdf:RDF xmlns:rdf=')
		expect(sidecarDecision(readXmp(written), false).flag).toBe('rejected')
	})
})
