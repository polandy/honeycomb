// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderPair } from '../../../src/logic/folder-pairs.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { useFolderPairs } from '../../../src/duplicates/folder-pairs-run.ts'
import { pageOf } from '../duplicates-fixtures.ts'
import { pair } from '../folder-pairs-fixtures.ts'

const PHASES = [{ phase: 'content' as const, done: 1, total: 1 }, { phase: 'rendered' as const, done: 0, total: 0 }, { phase: 'raw' as const, done: 0, total: 0 }]
const PREVIEW = { groups: 1, follow: 1, decide: 0, check: 0, reasons: {}, merge: { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } }

async function mountView(first: FolderPair, originalsProtected = false) {
	const groups = vi.fn(async () => pageOf([]))
	const duplicates = useDuplicatesRun({ groups, run: vi.fn(async () => ({ state: 'idle' as const, done: 1, total: 1, phases: PHASES })), start: vi.fn(), stop: vi.fn(), dismiss: vi.fn() } as never, () => () => {})
	duplicates.open()
	const list = vi.fn(async () => ({ pairs: [first], total: 1 }))
	const folderPairs = useFolderPairs({ pairs: list })
	await folderPairs.open()
	const pairRule = { save: vi.fn(async () => {}), preview: vi.fn(async () => PREVIEW) }
	const wrapper = mount(DuplicatesView, { props: { duplicates, roots: ['/Photos'], folderPairs, pairRule, originalsProtected, imageUrl: () => '', previewUrl: () => '' } })
	await flushPromises()
	await wrapper.find('[data-folder-pair]').trigger('click')
	await flushPromises()
	return { wrapper, list, groups, pairRule }
}

describe('the pair rule on the page', () => {
	// spec: DUPLICATES-007.11
	it('shows the rule above the groups of an opened pair and lists pairs and groups again after a save', async () => {
		const { wrapper, list, groups, pairRule } = await mountView(pair('1'))
		const listed = [list.mock.calls.length, groups.mock.calls.length]

		expect(wrapper.find('[data-pair-rule]').exists()).toBe(true)
		await wrapper.findAll('[data-pair-rule] input[type="radio"]')[1]!.setValue(true)
		await flushPromises()

		expect(pairRule.save).toHaveBeenCalledOnce()
		expect(list.mock.calls.length).toBeGreaterThan(listed[0]!)
		expect(groups.mock.calls.length).toBeGreaterThan(listed[1]!)
	})

	// spec: DUPLICATES-007.11
	it('shows no rule for a pair handled in Selection folders', async () => {
		const { wrapper } = await mountView(pair('1', { state: 'selection' }))

		expect(wrapper.find('[data-pair-rule]').exists()).toBe(false)
	})

	// spec: DUPLICATES-007.13
	it('still saves a rule while the admin protects the originals', async () => {
		const { wrapper, pairRule } = await mountView(pair('1'), true)

		expect(wrapper.find('[data-duplicate-batch-off]').exists()).toBe(true)
		const radios = wrapper.findAll('[data-pair-rule] input[type="radio"]')
		expect(radios.every((radio) => radio.attributes('aria-disabled') === undefined)).toBe(true)
		await radios[0]!.setValue(true)
		await flushPromises()

		expect(pairRule.save).toHaveBeenCalledOnce()
		expect(wrapper.find('[data-pair-rule-preview]').text()).toContain('1 follow the rule')
	})
})
