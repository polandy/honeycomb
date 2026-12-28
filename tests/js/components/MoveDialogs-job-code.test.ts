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

/** Goes on to New names. */
async function toNewNames(wrapper: Awaited<ReturnType<typeof openOnPair>>['wrapper']) {
	await confirmButton(wrapper).trigger('click')
	await flushPromises()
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
		await toNewNames(wrapper)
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

		expect(moving.template.file.value).toBe('{name}_{job}.{ext}')
		expect(wrapper.find('.move-job__add').exists()).toBe(false)
		await toNewNames(wrapper)
		expect(wrapper.find('.new-name__new').text()).toBe('IMG_1_Last')
		wrapper.unmount()
	})

	// spec: MOVE-005.4
	it('renders what is typed live', async () => {
		const { wrapper } = await openOnPair('{job}_{name}.{ext}', [])

		await field(wrapper).setValue('Hochzeit Müller')
		await flushPromises()

		expect(wrapper.find('.move-job__hint').text()).toBe('In the names as Hochzeit-Mueller')
		expect(wrapper.find('.move-job__error').exists()).toBe(false)
		await toNewNames(wrapper)
		expect(wrapper.find('.new-name__new').text()).toBe('Hochzeit-Mueller_IMG_1')
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBeUndefined()
		wrapper.unmount()
	})

	// spec: MOVE-005.6
	it('says nothing about a missing job code before the user left the field or pressed Move', async () => {
		const { wrapper } = await openOnPair('{job}_{name}.{ext}', [])

		expect(wrapper.find('.move-job__error').exists()).toBe(false)
		expect(wrapper.find('.move-landing__job--missing').exists()).toBe(false)
		expect(field(wrapper).attributes('aria-invalid')).toBe('false')
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBeUndefined()
		wrapper.unmount()
	})

	// spec: MOVE-005.6
	it('asks for the job code when the user leaves the empty field, and again when it is empty after sanitising', async () => {
		const { wrapper } = await openOnPair('{job}_{name}.{ext}', [])

		await field(wrapper).trigger('blur')

		expect(wrapper.find('.move-job__error').text()).toBe('Enter a job code')
		expect(wrapper.find('.move-landing__job--missing').text()).toBe('{job}')
		expect(field(wrapper).attributes('aria-invalid')).toBe('true')

		await field(wrapper).setValue('Hochzeit')
		expect(wrapper.find('.move-job__error').exists()).toBe(false)

		await field(wrapper).setValue(' ?! ')
		expect(wrapper.find('.move-job__error').text()).toBe('Enter a job code')
		wrapper.unmount()
	})

	// spec: MOVE-005.6
	it('does not go on without a job code and names the missing input', async () => {
		const { wrapper, sent, moving } = await openOnPair('{job}_{name}.{ext}', [])
		moving.go(2)
		await flushPromises()

		await confirmButton(wrapper).trigger('click')
		await flushPromises()

		expect(sent).toEqual([])
		expect(wrapper.find('.move-job__error').text()).toBe('Enter a job code')
		expect(wrapper.find('.move-dialog__missing').text()).toBe('Enter a job code first.')
		expect(moving.step.value).toBe(1)
		wrapper.unmount()
	})

	// spec: MOVE-005.6, MOVE-004.30
	it('names the missing target folder on Move before the job code', async () => {
		const mounted = mountDialogs({ template: '{job}_{name}.{ext}', recent: [] })
		mounted.moving.open([mounted.pair])
		await flushPromises()

		await confirmButton(mounted.wrapper).trigger('click')
		await flushPromises()

		expect(mounted.sent).toEqual([])
		expect(mounted.wrapper.find('.move-dialog__missing').text()).toBe('Choose a folder first.')
		mounted.wrapper.unmount()
	})

	// spec: MOVE-005.8
	it('puts a recent job code into the field when tapped', async () => {
		const { wrapper, moving } = await openOnPair('{job}_{name}.{ext}', ['Last', 'Older'])

		await wrapper.findAll('[aria-label="Recent job codes"] button')[1]!.trigger('click')

		expect(moving.jobCode.code.value).toBe('Older')
		expect(field(wrapper).element.value).toBe('Older')
		wrapper.unmount()
	})

	// spec: MOVE-005.6
	it('does not move on Enter in the field while the job code is empty', async () => {
		const { wrapper, sent } = await openOnPair('{job}_{name}.{ext}', [])

		field(wrapper).element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
		await flushPromises()

		expect(sent).toEqual([])
		wrapper.unmount()
	})
})
