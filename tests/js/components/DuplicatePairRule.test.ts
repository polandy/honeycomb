// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderPair } from '../../../src/logic/folder-pairs.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatePairRule from '../../../src/components/DuplicatePairRule.vue'
import { pair } from '../folder-pairs-fixtures.ts'

const PREVIEW = { groups: 412, follow: 398, decide: 10, check: 4, reasons: { 'flags-disagree': 10, 'other-larger': 4 }, merge: { ratings: 37, tagSets: 12, flags: 5, labels: 0, keepRaw: 0 } }

const CAVEAT = 'These counts can be incomplete or wrong: they hold only what honeycomb has read so far. Before anything moves, the confirmation reads the files.'

async function mountRule(over: Partial<FolderPair> = {}) {
	const api = { save: vi.fn(async () => {}), preview: vi.fn(async () => PREVIEW) }
	const wrapper = mount(DuplicatePairRule, { props: { pair: pair('1', over), api } })
	await flushPromises()
	return { api, wrapper }
}

const radios = (wrapper: Awaited<ReturnType<typeof mountRule>>['wrapper']) => wrapper.findAll('input[type="radio"]')

describe('DuplicatePairRule', () => {
	// spec: DUPLICATES-007.11
	it('offers both folders and decide per group as one radio group, the stored rule checked and side a suggested', async () => {
		const { wrapper } = await mountRule({ state: 'rule', keep: 'b' })

		expect(wrapper.find('fieldset legend').text()).toBe('Rule for this pair')
		expect(wrapper.findAll('label').map((label) => label.text())).toEqual(['Keep the copies in 2020-08 Gardasee Suggested', 'Keep the copies in Camera', 'Decide per group'])
		expect(new Set(radios(wrapper).map((radio) => radio.attributes('name'))).size).toBe(1)
		expect(radios(wrapper).map((radio) => (radio.element as HTMLInputElement).checked)).toEqual([false, true, false])
	})

	// spec: DUPLICATES-007.10, DUPLICATES-007.11
	it('saves a pick and shows its preview numbers, causes and merge in a polite live region', async () => {
		const { api, wrapper } = await mountRule()
		expect(wrapper.find('[data-pair-rule-preview]').text()).toBe('Pick a rule to see what it would do. Nothing changes until you review.')

		await radios(wrapper)[0]!.setValue(true)
		await flushPromises()

		expect(api.save).toHaveBeenCalledExactlyOnceWith('Photos/2020/2020-08 Gardasee', 'Photos/Handy-Backup 2020/DCIM/Camera', 'Photos/2020/2020-08 Gardasee')
		const preview = wrapper.find('[data-pair-rule-preview]')
		expect(preview.attributes('aria-live')).toBe('polite')
		expect(preview.text()).toContain('398 follow the rule · 10 decide · 4 check')
		expect(preview.text()).toContain('Needs a decision: flags disagree')
		expect(preview.text()).toContain('Check: the other copy is larger')
		expect(preview.text()).toContain('The merge writes into the keepers: 37 ratings, 12 tag sets, 5 flags.')
		expect(wrapper.emitted('ruleStored')).toHaveLength(1)
	})

	// spec: DUPLICATES-007.17
	it('says the merge counts can be incomplete while a group follows the rule, also when it names nothing', async () => {
		const api = { save: vi.fn(async () => {}), preview: vi.fn(async () => ({ ...PREVIEW, merge: { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } })) }
		const wrapper = mount(DuplicatePairRule, { props: { pair: pair('1', { state: 'rule', keep: 'a' }), api } })
		await flushPromises()

		expect(wrapper.find('[data-pair-rule-preview]').text()).toContain('The merge writes into the keepers: nothing.')
		expect(wrapper.find('[data-pair-rule-incomplete]').text()).toBe(CAVEAT)
	})

	// spec: DUPLICATES-007.17
	it('says nothing about incomplete counts while no group follows the rule', async () => {
		const api = { save: vi.fn(async () => {}), preview: vi.fn(async () => ({ ...PREVIEW, follow: 0, merge: { ratings: 0, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } })) }
		const wrapper = mount(DuplicatePairRule, { props: { pair: pair('1', { state: 'rule', keep: 'a' }), api } })
		await flushPromises()

		expect(wrapper.find('[data-pair-rule-preview]').text()).toContain('The merge writes into the keepers: nothing.')
		expect(wrapper.find('[data-pair-rule-incomplete]').exists()).toBe(false)
	})

	// spec: DUPLICATES-007.12
	it('keeps the stored rule checked and says a save failed', async () => {
		const { api, wrapper } = await mountRule({ state: 'rule', keep: 'b' })
		api.save.mockRejectedValueOnce(new Error('offline'))

		await radios(wrapper)[2]!.setValue(true)
		await flushPromises()

		expect(radios(wrapper).map((radio) => (radio.element as HTMLInputElement).checked)).toEqual([false, true, false])
		expect(wrapper.find('[data-pair-rule-failed]').text()).toBe('Could not save the rule. Try again.')
		expect(wrapper.emitted('ruleStored')).toBeUndefined()
	})

	// spec: DUPLICATES-007.10
	it('says a preview that failed and loads it again with Try again', async () => {
		const { api, wrapper } = await (async () => {
			const api = { save: vi.fn(async () => {}), preview: vi.fn(async () => PREVIEW) }
			api.preview.mockRejectedValueOnce(new Error('offline'))
			const wrapper = mount(DuplicatePairRule, { props: { pair: pair('1', { state: 'rule', keep: 'a' }), api } })
			await flushPromises()
			return { api, wrapper }
		})()
		expect(wrapper.find('[data-pair-rule-preview]').text()).toContain('Could not load the preview.')

		await wrapper.findAll('button').find((button) => button.text() === 'Try again')!.trigger('click')
		await flushPromises()

		expect(api.preview).toHaveBeenCalledTimes(2)
		expect(wrapper.find('[data-pair-rule-preview]').text()).toContain('398 follow the rule')
	})

	it('suggests nothing when both kinds rank alike', async () => {
		const { wrapper } = await mountRule({ b: { ...pair('1').a, folderId: 9, path: 'Photos/2021/2021-01 Rom' } })

		expect(wrapper.text()).not.toContain('Suggested')
	})
})
