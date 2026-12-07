// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { App as VueApp } from 'vue'

import { describe, expect, it, vi } from 'vitest'
import { ApiStatusError } from '../../src/api/index.ts'
import { installUnexpectedToast, unexpectedToast } from '../../src/shared/unexpected-toast.ts'

function raise(error: unknown) {
	const app = { config: {} } as unknown as VueApp
	const logger = { error: vi.fn() }
	installUnexpectedToast(app, logger as never)
	app.config.errorHandler?.(error, null, 'render function')
	return logger
}

describe('installUnexpectedToast', () => {
	// spec: APP-004.12
	it('offers the reference of an internal answer as a detail of the toast', () => {
		raise(new ApiStatusError(500, { error: 'internal', ref: 'a1b2c3d4' }, null))

		unexpectedToast.openDetails()

		expect(unexpectedToast.detailed.value?.details).toEqual(['Reference: a1b2c3d4'])
	})

	// spec: APP-004.12
	it('shows no reference for any other error', () => {
		raise(new Error('boom'))

		expect(unexpectedToast.current.value?.message).toBe('Something went wrong. Reload the page before you continue.')
		expect(unexpectedToast.current.value?.details).toBeUndefined()
	})
})
