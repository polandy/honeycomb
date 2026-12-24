// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, EditSettings, SourceFacts } from '../../../../src/logic/edit/schema.ts'
import type { EditWrite } from '../../../../src/logic/xmp/edit-merge.ts'
import type { XmpPacket } from '../../../../src/logic/xmp/model.ts'

import { describe, expect, it } from 'vitest'
import { EDIT_PROPERTIES } from '../../../../src/logic/edit/crs.ts'
import { neutral } from '../../../../src/logic/edit/schema.ts'
import { inOrientation, mergeEdit, sidecarEdit } from '../../../../src/logic/xmp/edit-merge.ts'
import { editProperties } from '../../../../src/logic/xmp/edit-props.ts'
import { checkedSidecar } from '../../../../src/logic/xmp/merge.ts'
import { EMPTY_PACKET, XmpSelfCheckError } from '../../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../../src/logic/xmp/serialize.ts'
import { CANONICAL_TIME, fixtureBytes, fixtureText, key, packetOf, text } from './xmp-builders.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw' }
const STORED = { width: 6000, height: 4000 }
const EXPOSED: EditSettings = { values: { exposure: 0.65, shadows: -12 }, grayscale: false, crop: null }
const EXPOSED_PROPERTIES = { 'crs:Exposure2012': '+0.65', 'crs:Shadows2012': '-12', 'crs:HasSettings': 'True' }

const editWrite = (settings: EditSettings | null, rest: Partial<EditWrite> = {}): EditWrite => ({ settings, size: STORED, source: RENDERED, orientation: 1, ...rest })

/** The crs and honeycomb properties of a packet as a plain object. */
const propertiesOf = (packet: XmpPacket) => Object.fromEntries(editProperties(packet))

/** The text of the sidecar with the edit written into it. */
function written(source: string | Uint8Array, edit: EditWrite): string {
	const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source
	const packet = readXmp(bytes)
	return new TextDecoder().decode(checkedSidecar(mergeEdit(packet, edit), false, CANONICAL_TIME, { bytes, packet }))
}

/** A sidecar's text without honeycomb's edit properties, the versions beside them and the declaration they need. */
function outsideEdit(sidecar: string): string {
	const names = [...EDIT_PROPERTIES, 'crs:ProcessVersion', 'crs:Version'].join('|')
	return sidecar
		.replaceAll(new RegExp(`\\s+(?:${names})="[^"]*"`, 'g'), '')
		.replaceAll(new RegExp(`\\s*<(${names})>[^<]*</\\1>`, 'g'), '')
		.replaceAll(/\s+xmlns:crs="[^"]*"/g, '')
}

const FOREIGN = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
   crs:Exposure2012="-1.00"
   crs:HasSettings='True'
   crs:HueAdjustmentRed="+5"
   crs:LensProfileEnable="1"
   tiff:Orientation="6">
   <crs:ToneCurvePV2012>
    <rdf:Seq>
     <rdf:li>0, 0</rdf:li>
     <rdf:li>255, 255</rdf:li>
    </rdf:Seq>
   </crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>`

describe('mergeEdit', () => {
	it('writes the changed settings and the bookkeeping into an empty packet', () => {
		expect(propertiesOf(mergeEdit(EMPTY_PACKET, editWrite(EXPOSED)))).toEqual({ ...EXPOSED_PROPERTIES, 'crs:ProcessVersion': '15.4', 'crs:Version': '17.0' })
	})

	it('writes nothing into an empty packet for a neutral edit and for a reset', () => {
		expect(mergeEdit(EMPTY_PACKET, editWrite(neutral(RENDERED)))).toEqual(EMPTY_PACKET)
		expect(mergeEdit(EMPTY_PACKET, editWrite(null))).toEqual(EMPTY_PACKET)
	})

	// spec: EDIT-001.7, XMP-001.39
	it.each(['digikam.xmp', 'digikam-rotated.xmp', 'darktable.xmp', 'prefixes.xmp', 'unknown-fields.xmp'])('leaves every byte of %s outside the edit as it is', (fixture) => {
		const before = fixtureText(fixture)

		const after = written(fixtureBytes(fixture), editWrite(EXPOSED))

		expect(propertiesOf(readXmp(new TextEncoder().encode(after)))).toMatchObject(EXPOSED_PROPERTIES)
		expect(outsideEdit(after)).toBe(outsideEdit(before))
	})

	// spec: EDIT-001.8
	it.each([['an edit', EXPOSED], ['a reset', null]] as const)('keeps the settings of another program byte for byte for %s', (_name, settings) => {
		const after = written(FOREIGN, editWrite(settings))

		expect(outsideEdit(after)).toBe(outsideEdit(FOREIGN))
		expect(after).toContain('crs:HueAdjustmentRed="+5"')
	})

	// spec: EDIT-001.8
	it('keeps the look and the versions Lightroom Classic wrote', () => {
		const before = fixtureText('corpus/lightroom-classic.xmp')

		const after = written(fixtureBytes('corpus/lightroom-classic.xmp'), editWrite(EXPOSED))

		expect(outsideEdit(after)).toBe(outsideEdit(before))
		const versions = (sidecar: string) => sidecar.match(/crs:(?:Process)?Version="[^"]*"/g)
		expect(versions(after)).toEqual(versions(before))
		const look = (sidecar: string) => sidecar.slice(sidecar.indexOf('<crs:Look>'), sidecar.indexOf('</crs:Look>'))
		expect(look(before)).toContain('Adobe Color')
		expect(look(after)).toBe(look(before))
	})

	// spec: EDIT-001.11
	it('removes only its own properties on a reset, and HasSettings only when no foreign setting is left', () => {
		const after = written(FOREIGN, editWrite(null))
		const own = packetOf({ 'crs:Exposure2012': '+1.00', 'crs:HasSettings': 'True', 'crs:ProcessVersion': '11.0', 'tiff:Orientation': '6', 'xmp:Rating': '3' })

		expect(after).toBe(FOREIGN.replace('\n   crs:Exposure2012="-1.00"', ''))
		expect(mergeEdit(own, editWrite(null)).properties).toEqual(packetOf({ 'crs:ProcessVersion': '11.0', 'tiff:Orientation': '6', 'xmp:Rating': '3' }).properties)
	})

	// spec: EDIT-001.11
	it('removes the white balance of a RAW on a reset also when the as-shot one is unknown, which a neutral edit keeps', () => {
		const custom = packetOf({ 'crs:WhiteBalance': 'Custom', 'crs:Temperature': '4000', 'crs:Tint': '+7', 'honeycomb:AsShotTemperature': '5200', 'honeycomb:AsShotTint': '0', 'crs:HasSettings': 'True' })

		expect(propertiesOf(mergeEdit(custom, editWrite(null, { source: RAW })))).toEqual({})
		expect(mergeEdit(custom, editWrite(neutral(RAW), { source: RAW }))).toEqual(custom)
	})

	it('keeps the qualifiers of a property it changes and gives a new one none', () => {
		const qualifiers = new Map([[key('dc:format'), text('kept')]])
		const packet: XmpPacket = { ...EMPTY_PACKET, properties: new Map([[key('crs:Exposure2012'), text('-1.00', qualifiers)]]) }

		const merged = mergeEdit(packet, editWrite(EXPOSED))

		expect(merged.properties.get(key('crs:Exposure2012'))).toEqual(text('+0.65', qualifiers))
		expect(merged.properties.get(key('crs:Shadows2012'))).toEqual(text('-12'))
	})
})

describe('sidecarEdit', () => {
	it('reads the settings, and names the foreign and the unreadable properties', () => {
		const packet = packetOf({ 'crs:Exposure2012': '+0.65', 'crs:Shadows2012': 'dark', 'crs:HueAdjustmentRed': '+5' })

		expect(sidecarEdit(packet, STORED, RENDERED, 1)).toEqual({
			settings: { ...neutral(RENDERED), values: { ...neutral(RENDERED).values, exposure: 0.65 } },
			foreign: ['crs:HueAdjustmentRed'],
			invalid: ['crs:Shadows2012'],
		})
	})

	/** The crop (100, −200), 1000 x 2000 at 3.5° of the photo as shown, on the stored photo of each orientation. */
	const ON_STORED: readonly (readonly [number, Crop])[] = [
		[1, { cx: 100, cy: -200, w: 1000, h: 2000, angle: 3.5 }],
		[2, { cx: -100, cy: -200, w: 1000, h: 2000, angle: -3.5 }],
		[3, { cx: -100, cy: 200, w: 1000, h: 2000, angle: 3.5 }],
		[4, { cx: 100, cy: 200, w: 1000, h: 2000, angle: -3.5 }],
		[5, { cx: -200, cy: 100, w: 2000, h: 1000, angle: -3.5 }],
		[6, { cx: -200, cy: -100, w: 2000, h: 1000, angle: 3.5 }],
		[7, { cx: 200, cy: -100, w: 2000, h: 1000, angle: -3.5 }],
		[8, { cx: 200, cy: 100, w: 2000, h: 1000, angle: 3.5 }],
	]

	// spec: XMP-001.40
	it.each(ON_STORED)('stores the crop of a photo shown in orientation %i on the stored photo, and reads it back as shown', (orientation, stored) => {
		const shown = ON_STORED[0]![1]

		const packet = mergeEdit(EMPTY_PACKET, editWrite({ ...EXPOSED, crop: shown }, { orientation }))

		expect(rounded(sidecarEdit(packet, STORED, RENDERED, 1).settings.crop)).toEqual(stored)
		expect(rounded(sidecarEdit(packet, STORED, RENDERED, orientation).settings.crop)).toEqual(shown)
	})
})

/** The crop to a tenth of a pixel; the rounding of its corners is 0.003 px of this photo. */
function rounded(crop: Crop | null): Crop | null {
	const tenth = (value: number) => Math.round(value * 10) / 10 + 0
	return crop === null ? null : { cx: tenth(crop.cx), cy: tenth(crop.cy), w: tenth(crop.w), h: tenth(crop.h), angle: crop.angle }
}

describe('inOrientation', () => {
	const CROP: Crop = { cx: 100, cy: -200, w: 1000, h: 2000, angle: 3.5 }

	// spec: EDIT-005.7
	it.each([2, 3, 4, 5, 6, 7, 8])('turns the crop with a photo shown in orientation %i, so that both write the same sidecar', (orientation) => {
		const upright = editWrite({ ...EXPOSED, crop: CROP })

		const turned = inOrientation(upright, orientation)

		expect(turned.orientation).toBe(orientation)
		expect(turned.settings!.crop).not.toEqual(CROP)
		expect(serializeXmp(mergeEdit(EMPTY_PACKET, turned), CANONICAL_TIME)).toEqual(serializeXmp(mergeEdit(EMPTY_PACKET, upright), CANONICAL_TIME))
	})

	it('leaves an edit alone that is on the photo as shown, has no crop or no settings', () => {
		const upright = editWrite({ ...EXPOSED, crop: CROP })
		expect(inOrientation(upright, 1)).toBe(upright)
		expect(inOrientation(editWrite(EXPOSED), 6)).toEqual({ ...editWrite(EXPOSED), orientation: 6 })
		expect(inOrientation(editWrite(null), 6).settings).toBeNull()
	})
})

describe('checkedSidecar with an edit', () => {
	const RATED = packetOf({ 'xmp:Rating': '3' })
	const merged = mergeEdit(RATED, editWrite(EXPOSED))

	// spec: XMP-001.32
	it('refuses a new sidecar whose edit reads back with another value', () => {
		const control = { ...merged, properties: new Map(merged.properties).set(key('crs:Exposure2012'), text('+0.65\u0001')) }

		expect(() => checkedSidecar(control, false, CANONICAL_TIME)).toThrow(XmpSelfCheckError)
	})

	// The packet claims what the bytes do not hold, so the patch leaves the difference in the file.
	// spec: XMP-001.32
	it.each([
		['without a setting the edit has', RATED, merged],
		['with a setting the edit does not have', packetOf({ 'xmp:Rating': '3', 'crs:Contrast2012': '+5' }), RATED],
	])('refuses a patched sidecar that reads back %s', (_name, inBytes, packet) => {
		expect(() => checkedSidecar(packet, false, CANONICAL_TIME, { bytes: serializeXmp(inBytes, CANONICAL_TIME), packet })).toThrow(XmpSelfCheckError)
	})

	it('returns bytes that read back with the edit', () => {
		expect(propertiesOf(readXmp(checkedSidecar(merged, false, CANONICAL_TIME)))).toMatchObject(EXPOSED_PROPERTIES)
	})
})
