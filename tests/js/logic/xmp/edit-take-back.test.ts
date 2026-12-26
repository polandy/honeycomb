// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../../../../src/logic/edit/schema.ts'
import type { EditWrite } from '../../../../src/logic/xmp/edit-merge.ts'
import type { XmpNode } from '../../../../src/logic/xmp/model.ts'

import { describe, expect, it } from 'vitest'
import { mergeEdit } from '../../../../src/logic/xmp/edit-merge.ts'
import { takenBack } from '../../../../src/logic/xmp/edit-take-back.ts'
import { checkedSidecar, mergeOrientation } from '../../../../src/logic/xmp/merge.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../../src/logic/xmp/serialize.ts'
import { CANONICAL_TIME, packetOf, textOf } from './xmp-builders.ts'

type Name = `${string}:${string}`

const exposed = (exposure: number): EditSettings => ({ values: { exposure }, grayscale: false, crop: null })
const write = (settings: EditSettings | null, orientation = 1): EditWrite => ({ settings, size: { width: 600, height: 400 }, source: { kind: 'rendered' }, orientation })
const bytesOf = (properties: Record<string, XmpNode | string>) => serializeXmp(packetOf(properties), CANONICAL_TIME)
const sidecarOf = (bytes: Uint8Array) => ({ bytes, packet: readXmp(bytes) })
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

/** The sidecar after the save of an edit. */
function saved(before: Uint8Array, edit: EditWrite, turns = false): Uint8Array {
	const { packet } = sidecarOf(before)
	const merged = mergeEdit(packet, edit)
	return checkedSidecar(turns ? mergeOrientation(merged, edit.orientation) : merged, false, CANONICAL_TIME, { bytes: before, packet })
}

/** The sidecar with the properties changed by someone else; null removes one. */
function changed(bytes: Uint8Array, changes: Readonly<Record<string, string | null>>): Uint8Array {
	const { packet } = sidecarOf(bytes)
	const properties = new Map(packet.properties)
	for (const [name, value] of Object.entries(changes)) {
		const [[key, node]] = [...packetOf({ [name]: value ?? '' }).properties] as [[string, XmpNode]]
		if (value === null) {
			properties.delete(key)
		} else {
			properties.set(key, node)
		}
	}
	return checkedSidecar({ ...packet, properties }, false, CANONICAL_TIME, { bytes, packet })
}

/** What a sidecar holds after the save from `before` to `after` is taken back. */
function back(current: Uint8Array, before: Uint8Array | null, after: Uint8Array, { to = write(null), turns = false }: { to?: EditWrite, turns?: boolean } = {}) {
	const { bytes, packet } = takenBack(sidecarOf(current), { trace: { path: '/P/A.xmp', before, after }, to, turns }, false, CANONICAL_TIME)
	expect(packet).toEqual(readXmp(bytes))
	return { bytes, of: (name: Name) => textOf(packet, name) }
}

const RATED = bytesOf({ 'xmp:Rating': '3' })

describe('takenBack', () => {
	// spec: EDIT-004.13
	it('answers the bytes before the save while nobody wrote since', () => {
		expect(back(saved(RATED, write(exposed(1))), RATED, saved(RATED, write(exposed(1)))).bytes).toBe(RATED)
	})

	// spec: EDIT-004.13
	it('leaves a sidecar that does not hold the save as it is', () => {
		const after = saved(RATED, write(exposed(1)))
		const other = changed(RATED, { 'xmp:Rating': '5' })
		expect(back(other, RATED, after).bytes).toEqual(other)
	})

	// spec: EDIT-004.13
	it('keeps every property another write changed, and gives the others their former value', () => {
		const before = bytesOf({ 'xmp:Rating': '3', 'crs:Exposure2012': '+0.50', 'crs:Contrast2012': '+10', 'crs:Shadows2012': '+7' })
		const after = saved(before, write({ values: { exposure: 1, contrast: 20 }, grayscale: false, crop: null }))
		const { of } = back(changed(after, { 'xmp:Rating': '4', 'crs:Contrast2012': '+30' }), before, after)

		expect([of('xmp:Rating'), of('crs:Exposure2012'), of('crs:Contrast2012'), of('crs:Shadows2012')]).toEqual(['4', '+0.50', '+30', '+7'])
	})

	// spec: EDIT-004.13
	it('does not bring a property back that another write set in its place', () => {
		const before = bytesOf({ 'crs:Contrast2012': '+10' })
		const after = saved(before, write(exposed(1)))
		expect(back(changed(after, { 'crs:Contrast2012': '+40' }), before, after).of('crs:Contrast2012')).toBe('+40')
	})

	// spec: EDIT-001.8, EDIT-004.13
	it('leaves the marks of the settings while settings of another program came in between', () => {
		const after = saved(RATED, write(exposed(1)))
		const { of } = back(changed(after, { 'crs:HueAdjustmentRed': '+5' }), RATED, after)

		expect([of('crs:Exposure2012'), of('crs:HueAdjustmentRed'), of('crs:HasSettings'), of('crs:ProcessVersion'), of('crs:Version')]).toEqual([undefined, '+5', 'True', '15.4', '17.0'])
	})

	// spec: EDIT-004.13
	it('takes the marks away where only the settings from before the save are left', () => {
		const before = bytesOf({ 'crs:HueAdjustmentRed': '+5' })
		const after = saved(before, write(exposed(1)))
		const { of } = back(changed(after, { 'xmp:Rating': '4' }), before, after)

		expect([of('crs:HueAdjustmentRed'), of('crs:HasSettings'), of('crs:ProcessVersion'), of('crs:Version')]).toEqual(['+5', undefined, undefined, undefined])
	})

	// spec: EDIT-004.13
	it('does not count a mark another program wrote as a setting that is left', () => {
		const after = saved(RATED, write(exposed(1)))
		const { of } = back(changed(after, { 'crs:Version': '18.0' }), RATED, after)

		expect([of('crs:Version'), of('crs:HasSettings'), of('crs:ProcessVersion')]).toEqual(['18.0', undefined, undefined])
	})

	// spec: EDIT-004.13
	it('gives the orientation back only for a save that turned the photo', () => {
		const after = saved(RATED, write(exposed(1), 6), true)
		const rated = changed(after, { 'xmp:Rating': '4' })

		expect(back(rated, RATED, after, { turns: true }).of('tiff:Orientation')).toBeUndefined()
		expect(back(rated, RATED, after).of('tiff:Orientation')).toBe('6')
		expect(back(after, RATED, after).of('tiff:Orientation')).toBe('6')
	})

	// spec: EDIT-004.13
	it('keeps an unused declaration the sidecar had, and only that', () => {
		const declared = new TextEncoder().encode(text(RATED).replace('xmlns:xmp=', 'xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" xmlns:xmp='))
		const after = saved(declared, write(exposed(1), 6), true)
		const bytes = text(back(changed(after, { 'xmp:Rating': '4' }), declared, after, { turns: true }).bytes)

		expect(bytes).toContain('xmlns:crs=')
		expect(bytes).not.toContain('xmlns:tiff=')
		expect(bytes).toBe(text(changed(declared, { 'xmp:Rating': '4' })))
	})
})

describe('takenBack on a sidecar the save created', () => {
	// spec: EDIT-004.13
	it('keeps the sidecar with the edit from before the save, and the turn only where the save made none', () => {
		const created = bytesOf({ 'xmp:Rating': '3', 'tiff:Orientation': '6', 'crs:Exposure2012': '+1.00', 'crs:HasSettings': 'True', 'crs:ProcessVersion': '15.4', 'crs:Version': '17.0' })

		const neutral = back(created, null, created)
		expect(text(neutral.bytes)).not.toContain('crs')
		expect([neutral.of('xmp:Rating'), neutral.of('tiff:Orientation')]).toEqual(['3', '6'])

		const former = back(created, null, created, { to: write(exposed(0.5)), turns: true })
		expect([former.of('crs:Exposure2012'), former.of('crs:HasSettings'), former.of('crs:Version'), former.of('tiff:Orientation')]).toEqual(['+0.50', 'True', '17.0', '1'])
	})
})
