// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useLastExportFolder } from '../../../src/edit/export-folder.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred } from './edit-fakes.ts'

beforeEach(() => void vi.spyOn(logger, 'error').mockImplementation(() => undefined))

describe('the last export folder', () => {
	// spec: EDIT-008.15
	it('is the one the server holds, null before it answers and without one', async () => {
		const last = useLastExportFolder({ loadViewState: async () => ({ export_folder: '/Photos/Copies' }), saveViewState: async () => undefined })
		expect(last.folder.value).toBeNull()
		await flushPromises()
		expect(last.folder.value).toBe('/Photos/Copies')

		const none = useLastExportFolder({ loadViewState: async () => ({}), saveViewState: async () => undefined })
		await flushPromises()
		expect(none.folder.value).toBeNull()
	})

	// spec: EDIT-008.15
	it('is stored when it changes, and a late answer of the server does not replace it', async () => {
		const answer = deferred<unknown>()
		const saved: unknown[] = []
		const last = useLastExportFolder({ loadViewState: () => answer.promise, saveViewState: async (patch) => void saved.push(patch) })
		last.remember('/New')
		last.remember('/New')
		answer.resolve({ export_folder: '/Old' })
		await flushPromises()

		expect(last.folder.value).toBe('/New')
		expect(saved).toEqual([{ export_folder: '/New' }])
	})

	it('stays for the session when the server does not take it', async () => {
		const last = useLastExportFolder({ loadViewState: async () => Promise.reject(new Error('down')), saveViewState: () => Promise.reject(new Error('down')) })
		last.remember('/New')
		await flushPromises()

		expect(last.folder.value).toBe('/New')
	})
})
