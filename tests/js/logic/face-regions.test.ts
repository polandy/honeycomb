// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { faceRegions } from '../../../src/logic/face-regions.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'

/** A sidecar with the given region list items. */
function sidecar(items: string): Uint8Array {
	return new TextEncoder().encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/" xmlns:stArea="http://ns.adobe.com/xmp/sType/Area#" xmlns:stDim="http://ns.adobe.com/xap/1.0/sType/Dimensions#">
<mwg-rs:Regions rdf:parseType="Resource">
<mwg-rs:AppliedToDimensions stDim:w="6000" stDim:h="4000" stDim:unit="pixel"/>
<mwg-rs:RegionList><rdf:Bag>${items}</rdf:Bag></mwg-rs:RegionList>
</mwg-rs:Regions>
</rdf:Description></rdf:RDF></x:xmpmeta>`)
}

/** One region list item in the attribute form Lightroom writes. */
function region(type: string, x: number, y: number, w: number, h: number, unit = 'normalized') {
	return `<rdf:li><rdf:Description mwg-rs:Name="Ann" mwg-rs:Type="${type}">
<mwg-rs:Area stArea:x="${x}" stArea:y="${y}" stArea:w="${w}" stArea:h="${h}" stArea:unit="${unit}"/></rdf:Description></rdf:li>`
}

describe('faceRegions', () => {
	// spec: SERIES-010.20
	it('reads only normalized faces, turned from centre to corner', () => {
		const packet = readXmp(sidecar(region('Face', 0.5, 0.4, 0.2, 0.3) + region('Pet', 0.2, 0.2, 0.1, 0.1) + region('Face', 3000, 1600, 1200, 1200, 'pixel')))

		const [face, ...others] = faceRegions(packet)

		expect(others).toEqual([])
		expect(face!.x).toBeCloseTo(0.4)
		expect(face!.y).toBeCloseTo(0.25)
		expect(face!.width).toBeCloseTo(0.2)
		expect(face!.height).toBeCloseTo(0.3)
	})

	// spec: SERIES-010.20
	it('reads the element form of a region too', () => {
		const item = `<rdf:li rdf:parseType="Resource"><mwg-rs:Type>Face</mwg-rs:Type><mwg-rs:Area rdf:parseType="Resource">
<stArea:x>0.5</stArea:x><stArea:y>0.5</stArea:y><stArea:w>0.5</stArea:w><stArea:h>0.5</stArea:h><stArea:unit>normalized</stArea:unit></mwg-rs:Area></rdf:li>`

		expect(faceRegions(readXmp(sidecar(item)))).toEqual([{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }])
	})

	// spec: SERIES-010.20
	it('keeps a face inside the photo and leaves out one outside or of no size', () => {
		const packet = readXmp(sidecar(region('Face', 0.875, 0.125, 0.25, 0.5) + region('Face', 1.5, 0.5, 0.25, 0.25) + region('Face', 0.5, 0.5, 0, 0.25) + region('Face', 0.5, 0.5, Number.NaN, 0.25)))

		expect(faceRegions(packet)).toEqual([{ x: 0.75, y: 0, width: 0.25, height: 0.375 }])
	})

	// spec: SERIES-010.20
	it('gives none without a packet, regions or region list', () => {
		expect(faceRegions(null)).toEqual([])
		expect(faceRegions(readXmp(new TextEncoder().encode('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>')))).toEqual([])
		expect(faceRegions(readXmp(sidecar('')))).toEqual([])
	})
})
