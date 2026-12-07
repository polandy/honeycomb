// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { reloadAction } from '../../src/shared/reload-action.ts'

describe('reloadAction', () => {
	// spec: MOVE-004.39
	it('offers Reload folder that runs the reload', () => {
		const reload = vi.fn()

		const action = reloadAction(reload)
		action?.run()

		expect(action?.label).toBe('Reload folder')
		expect(reload).toHaveBeenCalledOnce()
	})

	// spec: MOVE-004.39
	it('offers nothing where the flow cannot reload', () => {
		expect(reloadAction(undefined)).toBeNull()
	})
})
