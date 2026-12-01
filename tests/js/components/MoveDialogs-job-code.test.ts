// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { confirmButton, mountDialogs } from './mount-move-dialogs.ts'

/** The dialogs over the template, the recent job codes stored as `jobCodes`, open on the pair with `/Out` chosen. */
async function openOnPair(template: string, jobCodes: string[]) {
	const mounted = mountDialogs({ template })
	mounted.settings.value = { ...mounted.settings.value, moveJobCodes: jobCodes }
	mounted.moving.open([mounted.pair])
	mounted.moving.choose('/Out')
	await flushPromises()
	return mounted
}

const field = (wrapper: Awaited<ReturnType<typeof openOnPair>>['wrapper']) => wrapper.find<HTMLInputElement>('input[aria-label="Job code"]')

describe('MoveDialogs: job code', () => {
	// spec: MOVE-005.5, MOVE-004.6
	it('shows the Job code field, prefilled with the last job code, the recent ones as buttons and its parts marked in the new names', async () => {
		const { wrapper } = await openOnPair('{job}/{job}_{name}.{ext}', ['Last', 'Older'])

		expect(field(wrapper).element.value).toBe('Last')
		expect(field(wrapper).attributes('maxlength')).toBe('40')
		expect(wrapper.findAll('[aria-label="Recent job codes"] button').map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([['Last', 'true'], ['Older', 'false']])
		expect(wrapper.find('.move-job__hint').text()).toBe('In the names as Last')
		expect(wrapper.find('.new-names__header').text()).toBe('/Out/Last1 photo · 2 files')
		expect(wrapper.find('.new-name__new').text()).toBe('Last_IMG_1')
		expect(wrapper.find('.new-name__job').text()).toBe('Last')
		wrapper.unmount()
	})

	// spec: MOVE-005.5
	it('shows the Job code field for a template without {job} and adds {job} to the name', async () => {
		const { wrapper, moving } = await openOnPair('{name}.{ext}', ['Last'])

		expect(field(wrapper).element.value).toBe('Last')
		expect(wrapper.find('.move-job__hint').text()).toBe('The job code is not part of the names.')
		await wrapper.find('.move-job__add').trigger('click')
		await flushPromises()

		expect(moving.template.text.value).toBe('{name}_{job}.{ext}')
		expect(wrapper.find('.move-job__add').exists()).toBe(false)
		expect(wrapper.find('.new-name__new').text()).toBe('IMG_1_Last')
		wrapper.unmount()
	})

	// spec: MOVE-005.4, MOVE-005.6
	it('renders what is typed live and blocks the move while it is empty after sanitising', async () => {
		const { wrapper } = await openOnPair('{job}_{name}.{ext}', [])
		expect(wrapper.find('.move-job__error').text()).toBe('Enter a job code')
		expect(wrapper.find('.move-template__job--missing').text()).toBe('{job}')
		expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()

		await field(wrapper).setValue('Hochzeit Müller')
		await flushPromises()

		expect(wrapper.find('.move-job__hint').text()).toBe('In the names as Hochzeit-Mueller')
		expect(wrapper.find('.new-name__new').text()).toBe('Hochzeit-Mueller_IMG_1')
		expect(wrapper.find('.move-job__error').exists()).toBe(false)
		expect(wrapper.find('.move-template__job--missing').exists()).toBe(false)
		expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()

		await field(wrapper).setValue(' ?! ')
		expect(wrapper.find('.move-job__error').text()).toBe('Enter a job code')
		expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
		wrapper.unmount()
	})

	// spec: MOVE-005.8
	it('puts a recent job code into the field when tapped', async () => {
		const { wrapper, moving } = await openOnPair('{job}_{name}.{ext}', ['Last', 'Older'])

		await wrapper.findAll('[aria-label="Recent job codes"] button')[1]!.trigger('click')

		expect(moving.job.code.value).toBe('Older')
		expect(field(wrapper).element.value).toBe('Older')
		wrapper.unmount()
	})

	// spec: MOVE-005.6
	it('does not move on Enter in the field while the job code is empty', async () => {
		const { wrapper, sent } = await openOnPair('{job}_{name}.{ext}', [])

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
		await flushPromises()

		expect(sent).toEqual([])
		wrapper.unmount()
	})
})
