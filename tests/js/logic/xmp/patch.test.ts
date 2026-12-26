// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Element } from '@xmldom/xmldom'
import type { Flag } from '../../../../src/logic/decision.ts'
import type { XmpNode } from '../../../../src/logic/xmp/model.ts'

import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import { sidecarDecision } from '../../../../src/logic/xmp/decision.ts'
import { writeSidecar } from '../../../../src/logic/xmp/merge.ts'
import { NAMESPACE, xmpKey } from '../../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { patchXmp, sameNode } from '../../../../src/logic/xmp/patch.ts'
import { bag, CANONICAL_TIME, fixtureBytes, key, seq, text } from './xmp-builders.ts'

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
	return new TextEncoder().encode(sidecarText(description))
}

/** The text of `sidecar`. */
function sidecarText(description: string): string {
	return `<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="${RDF}">\n${description}\n </rdf:RDF>\n</x:xmpmeta>\n`
}

/** The text `patchXmp` makes of the sidecar read as `stated` when each key is set to its node or removed for null. */
function patchedText(bytes: Uint8Array, changes: readonly (readonly [string, XmpNode | null])[], stated = bytes, prefixes = new Map<string, string>()): string | null {
	const before = readXmp(stated)
	const properties = new Map(before.properties)
	for (const [name, node] of changes) {
		if (node === null) {
			properties.delete(name)
		} else {
			properties.set(name, node)
		}
	}
	const written = patchXmp(bytes, before, { ...before, properties, prefixes })
	return written === null ? null : decoder.decode(written)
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

	const [ONE, TWO, THREE, FOUR] = ['http://example.org/one/', 'http://example.org/two/', 'http://example.org/three/', 'http://example.org/four/']
	const XMP = `xmlns:xmp="${NAMESPACE.xmp}"`

	// spec: XMP-001.33
	it('keeps a byte order mark', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:pick="1"/>`)
		const marked = new Uint8Array([0xEF, 0xBB, 0xBF, ...original])

		const written = flagged(marked, 'rejected')

		expect([...written.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF])
		expect(decoder.decode(written.slice(3))).toBe(decoder.decode(original).replace('xmpDM:pick="1"', 'xmpDM:pick="-1"'))
	})

	// spec: XMP-001.33
	it('writes a new value of an element property in the element form', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${XMP}>\n   <xmp:Label>Red</xmp:Label>\n  </rdf:Description>`)

		expect(patchedText(original, [[key('xmp:Label'), seq(['Red'])]])).toBe(sidecarText(`  <rdf:Description rdf:about="" ${XMP}>\n   <xmp:Label>\n    <rdf:Seq>\n     <rdf:li>Red</rdf:li>\n    </rdf:Seq>\n   </xmp:Label>\n  </rdf:Description>`))
	})

	// spec: XMP-001.37
	it('writes a qualified value as an element with xml:lang and declares no prefix for xml', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>`)
		const title = text('Hi', new Map([[xmpKey(NAMESPACE.xml, 'lang'), text('en')]]))

		expect(patchedText(original, [[key('dc:title'), title]])).toBe(sidecarText(`  <rdf:Description rdf:about="" ${XMP} xmlns:dc="${NAMESPACE.dc}" xmp:Rating="2">\n   <dc:title xml:lang="en">Hi</dc:title>\n  </rdf:Description>`))
	})

	// spec: XMP-001.37
	it.each([
		['the next free number', `xmlns:ns="${ONE}" xmlns:ns1="${TWO}" ns:a="1" ns1:b="1"`, [THREE], new Map(), `xmlns:ns="${ONE}" xmlns:ns1="${TWO}" xmlns:ns2="${THREE}" ns:a="1" ns1:b="1" ns2:a="1"`],
		['one prefix per new namespace', `${XMP} xmp:Rating="2"`, [ONE, TWO], new Map(), `${XMP} xmlns:ns="${ONE}" xmlns:ns1="${TWO}" xmp:Rating="2" ns:a="1" ns1:b="1"`],
		['no prefix XML keeps for itself', `${XMP} xmp:Rating="2"`, [ONE], new Map([[ONE, 'xmlOne']]), `${XMP} xmlns:ns="${ONE}" xmp:Rating="2" ns:a="1"`],
	])('declares a new namespace under %s', (_case, attributes, namespaces, prefixes, expected) => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${attributes}/>`)
		const changes = namespaces.map((namespace, index) => [xmpKey(namespace, 'abc'.charAt(index)), text('1')] as const)

		expect(patchedText(original, changes, original, prefixes)).toBe(sidecarText(`  <rdf:Description rdf:about="" ${expected}/>`))
	})

	// spec: XMP-001.37
	it('declares the namespaces of qualifiers, nested fields and array items', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${XMP}>\n   <xmp:Rating>2</xmp:Rating>\n  </rdf:Description>`)
		const struct = (fields: [string, XmpNode][]): XmpNode => ({ value: { kind: 'struct', fields: new Map(fields) }, qualifiers: new Map() })
		const items: XmpNode = { value: { kind: 'array', array: 'Bag', items: [struct([[xmpKey(THREE, 'h'), text('2')]])] }, qualifiers: new Map() }

		const written = patchedText(original, [
			[key('xmp:Label'), struct([[xmpKey(ONE, 'f'), struct([[xmpKey(TWO, 'g'), text('1')]])]])],
			[key('xmp:Nickname'), items],
			[key('xmp:Rating'), text('3', new Map([[xmpKey(FOUR, 'q'), text('x')]]))],
		])

		expect(written).toBe(sidecarText(`  <rdf:Description rdf:about="" ${XMP} xmlns:ns="${FOUR}" xmlns:ns1="${ONE}" xmlns:ns2="${TWO}" xmlns:ns3="${THREE}">\n   <xmp:Rating rdf:parseType="Resource">\n    <rdf:value>3</rdf:value>\n    <ns:q>x</ns:q>\n   </xmp:Rating>\n   <xmp:Label rdf:parseType="Resource">\n    <ns1:f rdf:parseType="Resource">\n     <ns2:g>1</ns2:g>\n    </ns1:f>\n   </xmp:Label>\n   <xmp:Nickname>\n    <rdf:Bag>\n     <rdf:li rdf:parseType="Resource">\n      <ns3:h>2</ns3:h>\n     </rdf:li>\n    </rdf:Bag>\n   </xmp:Nickname>\n  </rdf:Description>`))
	})

	// spec: XMP-001.33
	it('drops only the declaration nothing uses any more, keeping other declarations and a value naming the namespace', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" xmlns:foo="${ONE}" ${XMP} xmlns:xmpDM="${NAMESPACE.xmpDM}" xmp:Label="${NAMESPACE.xmpDM}" xmpDM:pick="1" xmpDM:good="True"/>`)

		const written = decoder.decode(flagged(original, 'unflagged'))

		expect(written).toBe(sidecarText(`  <rdf:Description rdf:about="" xmlns:foo="${ONE}" ${XMP} xmp:Label="${NAMESPACE.xmpDM}"/>`))
	})

	// spec: XMP-001.33
	it('keeps a declaration that another property still uses', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:pick="1" xmpDM:good="True"/>`)

		expect(patchedText(original, [[key('xmpDM:pick'), null]])).toBe(sidecarText(`  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:good="True"/>`))
	})

	// spec: XMP-001.33
	it('keeps an unused declaration in another Description when a property only changes', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>\n  <rdf:Description rdf:about="" ${XMP}/>`)

		expect(patchedText(original, [[key('xmp:Rating'), text('3')]])).toBe(sidecarText(`  <rdf:Description rdf:about="" ${XMP} xmp:Rating="3"/>\n  <rdf:Description rdf:about="" ${XMP}/>`))
	})

	// spec: XMP-001.33
	it('adds a property to the Description that holds its namespace', () => {
		const original = sidecar(`  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>\n  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:good="False"/>`)

		expect(patchedText(original, [[key('xmpDM:pick'), text('1')]])).toBe(sidecarText(`  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>\n  <rdf:Description rdf:about="" xmlns:xmpDM="${NAMESPACE.xmpDM}" xmpDM:good="False" xmpDM:pick="1"/>`))
	})

	// spec: XMP-001.33
	it('passes over an element named Description in another namespace', () => {
		const description = `  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>`
		const original = sidecar(`  <ex:Description xmlns:ex="${ONE}"/>\n${description}`)

		expect(patchedText(original, [[key('xmp:Label'), text('Red')]], sidecar(description))).toBe(sidecarText(`  <ex:Description xmlns:ex="${ONE}"/>\n  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2" xmp:Label="Red"/>`))
	})

	// spec: XMP-001.33
	it.each([
		['an unprefixed attribute', 'about=""', sidecar(`  <rdf:Description rdf:about="" ${XMP}>\n   <xmp:Rating>2</xmp:Rating>\n  </rdf:Description>`)],
		['xml:lang', 'rdf:about="" xml:lang="en"', undefined],
	])('adds an element, not an attribute, to an element Description with %s', (_case, attributes, stated) => {
		const original = sidecar(`  <rdf:Description ${attributes} ${XMP}>\n   <xmp:Rating>2</xmp:Rating>\n  </rdf:Description>`)

		expect(patchedText(original, [[key('xmp:Label'), text('Red')]], stated)).toBe(sidecarText(`  <rdf:Description ${attributes} ${XMP}>\n   <xmp:Rating>2</xmp:Rating>\n   <xmp:Label>Red</xmp:Label>\n  </rdf:Description>`))
	})

	// spec: XMP-001.33
	it.each([
		['the children\'s own indent', '  ', '     ', '   '],
		['a mixed indent past the Description\'s', '\t', '\t ', ' '],
	])('indents a new element by %s', (_case, margin, inner, unit) => {
		const original = sidecar(`${margin}<rdf:Description rdf:about="" ${XMP}>\n${inner}<xmp:Rating>2</xmp:Rating>\n${margin}</rdf:Description>`)

		expect(patchedText(original, [[key('xmp:Label'), seq(['Red'])]])).toBe(sidecarText(`${margin}<rdf:Description rdf:about="" ${XMP}>\n${inner}<xmp:Rating>2</xmp:Rating>\n${inner}<xmp:Label>\n${inner}${unit}<rdf:Seq>\n${inner}${unit}${unit}<rdf:li>Red</rdf:li>\n${inner}${unit}</rdf:Seq>\n${inner}</xmp:Label>\n${margin}</rdf:Description>`))
	})

	// spec: XMP-001.33
	it('indents by one space in a file kept on one line', () => {
		const original = new TextEncoder().encode(`<rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about="" ${XMP}><xmp:Rating>2</xmp:Rating></rdf:Description></rdf:RDF>`)

		expect(patchedText(original, [[key('xmp:Label'), seq(['Red'])]])).toBe(`<rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about="" ${XMP}><xmp:Rating>2</xmp:Rating><xmp:Label>\n <rdf:Seq>\n  <rdf:li>Red</rdf:li>\n </rdf:Seq>\n</xmp:Label></rdf:Description></rdf:RDF>`)
	})

	// spec: XMP-001.33
	it('escapes both quotes in a single-quoted attribute', () => {
		const original = sidecar(`  <rdf:Description rdf:about='' xmlns:xmp='${NAMESPACE.xmp}' xmp:Label='x'/>`)

		expect(patchedText(original, [[key('xmp:Label'), text('it\'s "so"')]])).toBe(sidecarText(`  <rdf:Description rdf:about='' xmlns:xmp='${NAMESPACE.xmp}' xmp:Label='it&apos;s &quot;so&quot;'/>`))
	})

	// spec: XMP-001.36
	it('patches nothing when a Description binds rdf to another namespace', () => {
		const description = `  <rdf:Description rdf:about="" ${XMP} xmp:Rating="2"/>`
		const original = sidecar(`${description}\n  <r:Description xmlns:r="${RDF}" xmlns:rdf="${ONE}" r:about=""/>`)

		expect(patchedText(original, [[key('xmp:Rating'), text('3')]], sidecar(description))).toBeNull()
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
		['fewer qualifiers', text('1'), text('1', new Map([[key('xmp:Label'), text('a')]])), false],
		['other kinds', text('1'), seq(['1']), false],
		['a struct and a text', struct('1'), text('1'), false],
		['an array and a text', seq(['1']), text('1'), false],
		['equal URIs', uri('a'), uri('a'), true],
		['other URIs', uri('a'), uri('b'), false],
		['equal structs', struct('a'), struct('a'), true],
		['other structs', struct('a'), struct('b'), false],
		['structs of other fields', struct('a'), { value: { kind: 'struct', fields: new Map([[key('xmp:Rating'), text('a')]]) }, qualifiers: new Map() } as const, false],
		['equal arrays', seq(['1', '2']), seq(['1', '2']), true],
		['arrays of other lengths', seq(['1']), seq(['1', '2']), false],
		['longer and shorter arrays', seq(['1', '2']), seq(['1']), false],
		['other array kinds', seq(['1']), bag(['1']), false],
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

describe('writeSidecar: a property that declares its own namespace', () => {
	const XMP = 'http://ns.adobe.com/xap/1.0/'
	/** A sidecar whose Description has the attributes and holds the body. */
	const sidecar = (attributes: string, body: string) => new TextEncoder().encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about=""${attributes}>${body}</rdf:Description></rdf:RDF></x:xmpmeta>`)
	const rated = (bytes: Uint8Array, rating: 0 | 4 | 5) => writeSidecar(bytes, { rating }, false, CANONICAL_TIME)
	/** The rating elements and attributes in the text, by namespace. */
	function ratingsOf(bytes: Uint8Array): string[] {
		const description = descriptionOf(decoder.decode(bytes))
		const attribute = description.getAttributeNS(XMP, 'Rating')
		return [...(attribute === null || attribute === '' ? [] : [attribute]), ...[...description.getElementsByTagNameNS(XMP, 'Rating')].map((element) => element.textContent ?? '')]
	}

	// spec: XMP-001.41
	it.each([
		['on the element', ` xmlns:acme="urn:acme" acme:Kept="1"`, `<xmp:Rating xmlns:xmp="${XMP}">2</xmp:Rating>`],
		['as the default namespace on the element', ` xmlns:acme="urn:acme" acme:Kept="1"`, `<Rating xmlns="${XMP}">2</Rating>`],
		['as the default namespace on the Description', ` xmlns="${XMP}" xmlns:acme="urn:acme" acme:Kept="1"`, '<Rating>2</Rating>'],
		['under a prefix the Description gives another namespace', ` xmlns:xmp="urn:acme" xmp:Kept="1"`, `<xmp:Rating xmlns:xmp="${XMP}">2</xmp:Rating>`],
	])('replaces the one value, declared %s, on every write', (_case, attributes, body) => {
		const once = rated(sidecar(attributes, body), 4)
		const twice = rated(once, 5)

		expect(ratingsOf(once)).toEqual(['4'])
		expect(ratingsOf(twice)).toEqual(['5'])
		expect(readXmp(twice).conflicts).toEqual([])
		expect(readXmp(twice).properties.get(xmpKey('urn:acme', 'Kept'))).toEqual(text('1'))
		expect(decoder.decode(twice)).not.toContain('MetadataDate')
	})

	// spec: XMP-001.41
	it('leaves an element alone whose own declaration gives the prefix another namespace', () => {
		const written = rated(sidecar(` xmlns:xmp="${XMP}" xmp:Label="Red"`, '<xmp:Rating xmlns:xmp="urn:acme">2</xmp:Rating>'), 4)

		expect(ratingsOf(written)).toEqual(['4'])
		expect(readXmp(written).properties.get(xmpKey('urn:acme', 'Rating'))).toEqual(text('2'))
	})

	// spec: XMP-001.41
	it('keeps the name and place of an element whose prefix the Description declares too', () => {
		const written = decoder.decode(rated(sidecar(` xmlns:xap="${XMP}" xap:Label="Red"`, `<xap:Rating xmlns:xap="${XMP}">2</xap:Rating>`), 4))

		expect(written).toContain('<xap:Rating>4</xap:Rating>')
		expect(written.match(/xmlns:/g)).toHaveLength(3)
	})

	// spec: XMP-001.41
	it('joins the Description whose element declares the namespace itself', () => {
		const bytes = new TextEncoder().encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"><rdf:Description xmlns:acme="urn:acme" acme:Kept="1"/><rdf:Description><xmp:Label xmlns:xmp="${XMP}">Red</xmp:Label></rdf:Description></rdf:RDF></x:xmpmeta>`)

		const [first, second] = new DOMParser().parseFromString(decoder.decode(rated(bytes, 4)), 'text/xml').getElementsByTagNameNS(RDF, 'Description')

		expect(first!.hasAttributeNS(XMP, 'Rating')).toBe(false)
		expect(second!.getElementsByTagNameNS(XMP, 'Rating')).toHaveLength(1)
	})

	// spec: XMP-001.41
	it('removes a property that declares its own namespace', () => {
		const written = writeSidecar(sidecar(` xmlns:acme="urn:acme" acme:Kept="1"`, `<xmpDM:pick xmlns:xmpDM="${NAMESPACE.xmpDM}">1</xmpDM:pick>`), { flag: 'unflagged' }, false, CANONICAL_TIME)

		expect(decoder.decode(written)).not.toContain('pick')
		expect(sidecarDecision(readXmp(written), false).flag).toBe('unflagged')
	})
})
