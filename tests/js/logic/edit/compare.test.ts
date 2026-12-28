// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { beforeOf, NO_HOLD, splitAt, withHold } from '../../../../src/logic/edit/compare.ts'
import { neutral, SHARPENING_ID } from '../../../../src/logic/edit/schema.ts'

const CROP = { cx: 17, cy: -11, w: 128, h: 86, angle: 7.5 }
const EDITED: EditSettings = { values: { exposure: 1, sharpening: 90, vignette: -50 }, grayscale: true, crop: CROP }

describe('beforeOf', () => {
	// spec: EDIT-004.15
	it.each(['rendered', 'raw'] as const)('keeps the crop and angle of a %s picture and clears everything else', (kind) => {
		expect(beforeOf(EDITED, { kind })).toEqual({ ...neutral({ kind }), crop: CROP })
		expect(beforeOf(EDITED, { kind }).grayscale).toBe(false)
		expect(beforeOf(EDITED, { kind }).values.exposure).toBe(0)
	})

	it('keeps a RAW picture sharpened by 40 and a rendered one not at all', () => {
		expect(beforeOf(EDITED, { kind: 'raw' }).values[SHARPENING_ID]).toBe(40)
		expect(beforeOf(EDITED, { kind: 'rendered' }).values[SHARPENING_ID]).toBe(0)
	})

	it('has no crop where the edit has none, and takes the white balance as shot', () => {
		const asShot = { temperature: 4200, tint: 8 }

		expect(beforeOf({ ...EDITED, crop: null }, { kind: 'raw', asShot })).toEqual(neutral({ kind: 'raw', asShot }))
	})

	it('leaves the edit it was given as it was', () => {
		const settings = { ...EDITED }
		beforeOf(settings, { kind: 'rendered' })

		expect(settings).toEqual(EDITED)
	})
})

describe('splitAt', () => {
	// spec: EDIT-004.16
	it.each([[0, 0], [0.5, 400], [0.25, 200], [1, 800], [-0.2, 0], [1.7, 800]])('places %s of 800 at %s, never outside', (position, column) => {
		expect(splitAt(position, 800)).toBe(column)
	})

	it('has no column on nothing', () => {
		expect(splitAt(0.5, 0)).toBe(0)
	})
})

describe('the hold', () => {
	it('holds as long as any of its sources is down', () => {
		const byKey = withHold(NO_HOLD, 'keyboard', true)
		const both = withHold(byKey, 'photo', true)

		expect(withHold(both, 'keyboard', false).size).toBe(1)
		expect(withHold(withHold(both, 'keyboard', false), 'photo', false).size).toBe(0)
		expect(NO_HOLD.size).toBe(0)
	})

	it('does not count a source twice, as a repeating key would, and ignores the release of one not held', () => {
		const held = withHold(withHold(NO_HOLD, 'keyboard', true), 'keyboard', true)

		expect(held.size).toBe(1)
		expect(withHold(held, 'button', false)).toEqual(held)
		expect(withHold(NO_HOLD, 'keyboard', false).size).toBe(0)
	})
})
