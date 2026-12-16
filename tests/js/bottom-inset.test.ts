// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { BOTTOM_INSET_PROPERTY, clearBottomInset, setBottomInset } from '../../src/shared/bottom-inset.ts'

describe('bottom inset', () => {
	// spec: MOVE-006.36
	it('holds the height of the bar at the foot until it is cleared', () => {
		const style = document.documentElement.style

		setBottomInset(143)
		expect(style.getPropertyValue(BOTTOM_INSET_PROPERTY)).toBe('143px')
		setBottomInset(60)
		expect(style.getPropertyValue(BOTTOM_INSET_PROPERTY)).toBe('60px')
		clearBottomInset()
		expect(style.getPropertyValue(BOTTOM_INSET_PROPERTY)).toBe('')
	})
})
