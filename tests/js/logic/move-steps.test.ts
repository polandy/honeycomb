// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { advance, preselectedTarget } from '../../../src/logic/move-steps.ts'

describe('advance', () => {
	// spec: MOVE-004.24
	it('goes on when nothing before the step is missing', () => {
		expect(advance(2, [])).toEqual({ ok: true })
		expect(advance(3, [])).toEqual({ ok: true })
		expect(advance(4, [])).toEqual({ ok: true })
	})

	// spec: MOVE-004.30
	it('names the first missing input in the order of the dialog and the step that lacks it', () => {
		expect(advance(2, ['file', 'folder', 'job', 'target'])).toEqual({ ok: false, step: 1, missing: 'target' })
		expect(advance(2, ['folder', 'job'])).toEqual({ ok: false, step: 1, missing: 'job' })
		expect(advance(4, ['file', 'folder'])).toEqual({ ok: false, step: 1, missing: 'folder' })
		expect(advance(4, ['file'])).toEqual({ ok: false, step: 2, missing: 'file' })
	})

	// spec: MOVE-004.30
	it('lets Next leave Destination while only the file pattern is wrong', () => {
		expect(advance(2, ['file'])).toEqual({ ok: true })
		expect(advance(3, ['file'])).toEqual({ ok: false, step: 2, missing: 'file' })
	})
})

describe('preselectedTarget', () => {
	// spec: MOVE-004.34
	it('is the last recent target outside the open folder set', () => {
		expect(preselectedTarget(['/Out', '/Trip'], ['/Trip'])).toBe('/Out')
	})

	// spec: MOVE-004.34
	it('is none when the last recent target is open or there is none', () => {
		expect(preselectedTarget(['/Trip', '/Out'], ['/Trip'])).toBeNull()
		expect(preselectedTarget([], ['/Trip'])).toBeNull()
	})
})
