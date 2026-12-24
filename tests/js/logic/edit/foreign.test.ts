// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { foreignState } from '../../../../src/logic/edit/foreign.ts'

describe('foreignState', () => {
	// spec: EDIT-004.19
	it('says elsewhere once a sidecar names one foreign setting, and none without', () => {
		expect(foreignState({ foreign: [] })).toBe('none')
		expect(foreignState({ foreign: ['crs:ToneCurvePV2012'] })).toBe('elsewhere')
	})
})
