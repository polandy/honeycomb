// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { editProperties } from '../../../../src/logic/xmp/edit-props.ts'
import { EMPTY_PACKET } from '../../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { fixtureBytes, packetOf } from './xmp-builders.ts'

describe('editProperties', () => {
	it('gives the crs and honeycomb properties under their prefixed names and nothing else', () => {
		const packet = packetOf({ 'crs:Exposure2012': '+0.65', 'honeycomb:Profile': 'Vivid', 'xmp:Rating': '3', 'darktable:history': '' })

		expect(editProperties(packet)).toEqual(new Map([['crs:Exposure2012', '+0.65'], ['honeycomb:Profile', 'Vivid']]))
	})

	it('names a property by its namespace, whatever prefix the file uses', () => {
		const source = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
			<rdf:Description rdf:about="" xmlns:raw="http://ns.adobe.com/camera-raw-settings/1.0/" xmlns:crs="http://example.org/other/" raw:Shadows2012="-12" crs:Contrast2012="+5"/>
		</rdf:RDF></x:xmpmeta>`

		expect(editProperties(readXmp(new TextEncoder().encode(source)))).toEqual(new Map([['crs:Shadows2012', '-12']]))
	})

	// spec: EDIT-001.10
	it('gives a structure and a list an empty text, so they are seen', () => {
		const props = editProperties(readXmp(fixtureBytes('corpus/lightroom-classic.xmp')))

		expect(props.get('crs:ToneCurvePV2012')).toBe('')
		expect(props.get('crs:Look')).toBe('')
		expect(props.get('crs:Exposure2012')).toBe('+0.35')
		expect(props.size).toBe(20)
	})

	it('is empty for an empty packet', () => {
		expect(editProperties(EMPTY_PACKET)).toEqual(new Map())
	})
})
