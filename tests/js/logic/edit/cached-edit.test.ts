// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { cachedEdit, editOfCache } from '../../../../src/logic/edit/cached-edit.ts'
import { readEdit } from '../../../../src/logic/edit/crs.ts'
import { editProperties } from '../../../../src/logic/xmp/edit-props.ts'
import { packetOf, seq } from '../xmp/xmp-builders.ts'

const SIZE = { width: 6000, height: 4000 }
const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw' }

describe('cachedEdit', () => {
	// spec: EDIT-001.16
	it('is the edit properties as JSON, keys sorted, without what is no part of the edit', () => {
		const packet = packetOf({ 'xmp:Rating': '3', 'crs:HasSettings': 'True', 'crs:Version': '17.0', 'crs:ToneCurvePV2012': seq(['0, 0', '255, 255']), 'crs:Exposure2012': '+0.65' })

		expect(cachedEdit(packet)).toBe('{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}')
	})

	// spec: EDIT-001.16
	it.each([
		['no settings', {}],
		['only a tone curve', { 'crs:ToneCurvePV2012': seq(['0, 0', '255, 255']) }],
		['a tone curve and HasSettings', { 'crs:ToneCurvePV2012': seq(['0, 0', '255, 255']), 'crs:HasSettings': 'True' }],
		['only the as-shot note', { 'honeycomb:AsShotTemperature': '5450', 'honeycomb:AsShotTint': '+3', 'crs:HasSettings': 'True' }],
	])('is null for a sidecar with %s', (_name, properties) => {
		expect(cachedEdit(packetOf(properties))).toBeNull()
	})
})

describe('editOfCache', () => {
	// spec: EDIT-001.16
	it('reads a RAW\'s white balance, profile, noise reduction and as-shot note back as the sidecar states them', () => {
		const packet = packetOf({
			'crs:WhiteBalance': 'Custom',
			'crs:Temperature': '6500',
			'crs:Tint': '+10',
			'honeycomb:AsShotTemperature': '5450',
			'honeycomb:AsShotTint': '+3',
			'honeycomb:Profile': 'Vivid',
			'crs:LuminanceSmoothing': '20',
			'crs:HasSettings': 'True',
		})
		const text = cachedEdit(packet)!

		expect(Object.keys(JSON.parse(text))).toEqual([...editProperties(packet).keys()].sort())
		expect(editOfCache(text, SIZE, RAW)).toEqual(readEdit(editProperties(packet), SIZE, RAW))
		expect(editOfCache(text, SIZE, RAW)?.settings.values).toMatchObject({ temperature: 6500, tint: 10, profile: 2 })
	})

	// spec: EDIT-001.16
	it('reads a crop back on a photo of the given size', () => {
		const packet = packetOf({ 'crs:HasCrop': 'True', 'crs:CropLeft': '0.25', 'crs:CropRight': '0.75' })

		const read = editOfCache(cachedEdit(packet)!, SIZE, RENDERED)

		expect(read?.settings.crop).not.toBeNull()
		expect(read).toEqual(readEdit(editProperties(packet), SIZE, RENDERED))
	})

	// spec: EDIT-001.16
	it.each(['', '{"crs:Exposure2012":"+0.', 'null', '7', '["+0.65"]', '{"crs:Exposure2012":0.65}'])('is null for the broken text %j', (text) => {
		expect(editOfCache(text, SIZE, RENDERED)).toBeNull()
	})
})
