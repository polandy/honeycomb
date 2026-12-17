// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
// @vitest-environment happy-dom
import { copyVersionWithToast } from '../../src/settings/copy-version.ts'

const VERSION = { honeycomb: '0.15.0', nextcloud: '32.0.3' }

describe('copyVersionWithToast', () => {
	// spec: SETTINGS-001.43
	it('copies both versions and says so', async () => {
		const write = vi.fn(async () => {})
		const toast = vi.fn()
		const fail = vi.fn()

		await copyVersionWithToast(VERSION, write, toast, fail)

		expect(write).toHaveBeenCalledExactlyOnceWith('honeycomb 0.15.0, Nextcloud 32.0.3')
		expect(toast).toHaveBeenCalledExactlyOnceWith('Copied the version')
		expect(fail).not.toHaveBeenCalled()
	})

	// spec: SETTINGS-001.43
	it('shows an error toast when the clipboard refuses', async () => {
		const toast = vi.fn()
		const fail = vi.fn()

		await copyVersionWithToast(VERSION, async () => Promise.reject(new Error('denied')), toast, fail)

		expect(fail).toHaveBeenCalledExactlyOnceWith('Could not copy the version.')
		expect(toast).not.toHaveBeenCalled()
	})

	// spec: SETTINGS-001.43
	it('shows the error toast when the page names no version', async () => {
		const write = vi.fn(async () => {})
		const fail = vi.fn()

		await copyVersionWithToast(null, write, vi.fn(), fail)

		expect(write).not.toHaveBeenCalled()
		expect(fail).toHaveBeenCalledExactlyOnceWith('Could not copy the version.')
	})
})
