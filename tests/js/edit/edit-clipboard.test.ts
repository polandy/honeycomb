// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ViewStatePatch } from '../../../src/logic/view-state.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkedCount, useEditClipboard } from '../../../src/edit/edit-clipboard.ts'
import { defaultSelection } from '../../../src/logic/edit/copy-selection.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, writeOf } from './edit-fakes.ts'

beforeEach(() => {
	vi.restoreAllMocks()
})

/** A clipboard over a view state that answers and saves as told. */
function clipboard(load: () => Promise<unknown>, save: (patch: ViewStatePatch) => Promise<void> = async () => undefined) {
	const saved: ViewStatePatch[] = []
	const made = useEditClipboard({ loadViewState: load, saveViewState: (patch) => {
		saved.push(patch)
		return save(patch)
	} })
	return { made, saved }
}

describe('the remembered selection', () => {
	// spec: EDIT-006.1, LOUPE-003.12
	it('opens as stored, ignores an unknown setting and gives one it does not name its default', async () => {
		const { made } = clipboard(async () => ({ edit_copy_selection: { exposure: false, crop: true, healing: true, contrast: 'yes' } }))
		await flushPromises()

		const expected = new Set(defaultSelection())
		expected.delete('exposure')
		expected.add('crop')
		expect([...made.selection.value].toSorted()).toEqual([...expected].toSorted())
	})

	// spec: EDIT-006.1
	it.each([null, 'text', {}, { edit_copy_selection: null }, { edit_copy_selection: 'crop' }, { edit_copy_selection: [true] }])('is the default for the view state %j', async (state) => {
		const { made } = clipboard(async () => state)
		await flushPromises()

		expect(made.selection.value).toEqual(defaultSelection())
	})

	it('is the default when the view state cannot be read, which is logged', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { made } = clipboard(async () => {
			throw new Error('down')
		})
		await flushPromises()

		expect(made.selection.value).toEqual(defaultSelection())
		expect(error.mock.calls.map(([text]) => text)).toEqual(['Could not read which settings to copy; the defaults apply'])
	})

	// spec: EDIT-006.5, LOUPE-003.12
	it('is what the user copied last, stored as a boolean per setting, even when the first read comes later', async () => {
		const answer = deferred<unknown>()
		const { made, saved } = clipboard(() => answer.promise)
		made.copy(writeOf(exposed(1)), 'IMG_1', new Set(['exposure']))
		answer.resolve({ edit_copy_selection: { exposure: false, contrast: true } })
		await flushPromises()

		expect([...made.selection.value]).toEqual(['exposure'])
		expect(saved).toHaveLength(1)
		const stored = saved[0]!.edit_copy_selection!
		expect(Object.entries(stored).filter(([, checked]) => checked)).toEqual([['exposure', true]])
		expect(Object.keys(stored)).toEqual(expect.arrayContaining(['crop', 'rotate', 'whiteBalance', 'profile', 'noiseReduction']))
	})

	it('stays in this session when it cannot be stored, which is logged only', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { made } = clipboard(async () => ({}), async () => {
			throw new Error('down')
		})
		made.copy(writeOf(exposed(1)), 'IMG_1', new Set(['contrast']))
		await flushPromises()

		expect([...made.selection.value]).toEqual(['contrast'])
		expect(error.mock.calls.map(([text]) => text)).toEqual(['Could not save which settings to copy'])
	})
})

describe('the clip', () => {
	// spec: EDIT-006.5, EDIT-006.11
	it('is empty before the first copy and holds the checked settings with the name after it', () => {
		const { made } = clipboard(async () => ({}))
		expect(made.clip.value).toBeNull()

		made.copy(writeOf(exposed(1), 6), 'IMG_1', new Set(['exposure', 'rotate', 'profile']))

		expect(made.clip.value).toMatchObject({ from: 'IMG_1', orientation: 6, settings: { checked: ['exposure', 'rotate'], values: { exposure: 1 } } })
	})

	it('copies the neutral values of a photo without an edit', () => {
		const { made } = clipboard(async () => ({}))
		made.copy(writeOf(null), 'IMG_1', new Set(['exposure']))

		expect(made.clip.value!.settings.values).toEqual({ exposure: null })
	})

	it('counts only the settings a photo of the kind has', () => {
		expect(checkedCount(new Set(['exposure', 'profile']), 'rendered')).toBe(1)
		expect(checkedCount(new Set(['exposure', 'profile']), 'raw')).toBe(2)
	})
})
