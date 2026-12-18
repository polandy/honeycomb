// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { usePairRule } from '../../../src/duplicates/pair-rule-run.ts'
import { pair } from '../folder-pairs-fixtures.ts'

const PREVIEW = { groups: 2, follow: 2, decide: 0, check: 0, reasons: {}, merge: { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } }
const ONE = pair('1')

function setUp(keep: 'a' | 'b' | null = null) {
	const api = { save: vi.fn(async () => {}), preview: vi.fn(async () => PREVIEW) }
	const saved = vi.fn()
	return { api, saved, rule: usePairRule(api, () => ({ ...ONE, keep }), saved) }
}

describe('usePairRule', () => {
	// spec: DUPLICATES-007.11
	it('saves a pick with the kept path, tells the page and loads its preview', async () => {
		const { api, saved, rule } = setUp()

		await rule.pick('a')

		expect(api.save).toHaveBeenCalledExactlyOnceWith(ONE.a.path, ONE.b.path, ONE.a.path)
		expect(api.preview).toHaveBeenCalledExactlyOnceWith(ONE.a.path, ONE.b.path, ONE.a.path)
		expect([rule.stored.value, rule.picked.value, rule.saving.value, rule.saveFailed.value]).toEqual(['a', 'a', false, false])
		expect(rule.preview.value).toEqual(PREVIEW)
		expect(saved).toHaveBeenCalledOnce()
	})

	// spec: DUPLICATES-007.11
	it('saves decide per group as no kept path and shows no preview', async () => {
		const { api, rule } = setUp('b')
		await rule.loadPreview()
		expect(rule.preview.value).toEqual(PREVIEW)

		await rule.pick(null)

		expect(api.save).toHaveBeenCalledExactlyOnceWith(ONE.a.path, ONE.b.path, null)
		expect(api.preview).toHaveBeenCalledOnce()
		expect(rule.preview.value).toBeNull()
	})

	// spec: DUPLICATES-007.12
	it('puts a pick that fails to save back to the stored rule and says so', async () => {
		const { api, saved, rule } = setUp('b')
		api.save.mockRejectedValueOnce(new Error('offline'))

		await rule.pick('a')

		expect([rule.stored.value, rule.picked.value, rule.saveFailed.value, rule.saving.value]).toEqual(['b', 'b', true, false])
		expect(saved).not.toHaveBeenCalled()
		expect(api.preview).not.toHaveBeenCalled()

		await rule.pick('a')
		expect([rule.stored.value, rule.saveFailed.value]).toEqual(['a', false])
	})

	// spec: DUPLICATES-007.11
	it('ignores the stored rule picked again and saves the last pick made while one saves after it', async () => {
		const { api, rule } = setUp('a')

		await rule.pick('a')
		const first = rule.pick('b')
		await rule.pick('a')
		await rule.pick(null)
		await first

		expect(api.save.mock.calls).toEqual([[ONE.a.path, ONE.b.path, ONE.b.path], [ONE.a.path, ONE.b.path, null]])
		expect([rule.stored.value, rule.picked.value]).toEqual([null, null])
	})

	// spec: DUPLICATES-007.10
	it('says a preview that fails and loads it again', async () => {
		const { api, rule } = setUp('a')
		api.preview.mockRejectedValueOnce(new Error('offline'))

		await rule.loadPreview()
		expect([rule.preview.value, rule.previewFailed.value]).toEqual([null, true])

		await rule.loadPreview()
		expect([rule.preview.value, rule.previewFailed.value]).toEqual([PREVIEW, false])
	})

	it('drops the answer of an older preview', async () => {
		const { api, rule } = setUp('a')
		let release = (): void => {}
		api.preview.mockImplementationOnce(() => new Promise((resolve) => {
			release = () => resolve({ ...PREVIEW, follow: 9 })
		}))
		const older = rule.loadPreview()
		await rule.loadPreview()
		release()
		await older

		expect(rule.preview.value?.follow).toBe(2)
	})
})
