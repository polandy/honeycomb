// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { confirmButton, mountDialogs } from './mount-move-dialogs.ts'

/** The dialogs over `template` with the recent job code `Zoo`, open on the pair and the single. */
async function openOnTwo(template = '{name}.{ext}') {
	const mounted = mountDialogs({ template })
	mounted.settings.value = { ...mounted.settings.value, moveJobCodes: ['Zoo'] }
	mounted.moving.open([mounted.pair, mounted.single])
	await flushPromises()
	return mounted
}

type Wrapper = Awaited<ReturnType<typeof openOnTwo>>['wrapper']

const presets = (wrapper: Wrapper) => wrapper.findAll('.move-template__chip')
const presetOf = (wrapper: Wrapper, label: string) => presets(wrapper).find((chip) => chip.text() === label)!
const field = (wrapper: Wrapper) => wrapper.find<HTMLInputElement>('.move-template__field')

describe('MoveDialogs: steps', () => {
	// spec: MOVE-004.24
	it('shows the four numbered steps, the first three left of New names', async () => {
		const { wrapper } = await openOnTwo()

		expect(wrapper.findAll('.move-step__title').map((title) => title.text())).toEqual(['1To', '2Job code', '3Name template', '4New names'])
		expect(wrapper.findAll('.move-dialog__inputs .move-step__title').map((title) => title.text())).toEqual(['1To', '2Job code', '3Name template'])
		expect(wrapper.find('.move-dialog__names .move-step__title').text()).toBe('4New names')
		expect(wrapper.find('.new-names__empty').text()).toBe('Choose a folder to see the new names.')
		wrapper.unmount()
	})
})

describe('MoveDialogs: name template', () => {
	// spec: MOVE-004.25
	it('offers the presets and Custom, shows the first photo\'s example and follows a preset', async () => {
		const { wrapper, moving } = await openOnTwo()

		expect(presets(wrapper).map((chip) => [chip.text(), chip.attributes('aria-checked')])).toEqual([
			['By day and job', 'false'],
			['By job', 'false'],
			['By day', 'false'],
			['Job and number', 'false'],
			['Keep names', 'true'],
			['Custom', 'false'],
		])
		expect(wrapper.find('.move-template__example').text()).toBe('IMG_1.JPG')

		await presetOf(wrapper, 'By job').trigger('click')
		moving.choose('/Out')
		await flushPromises()

		expect(presetOf(wrapper, 'By job').attributes('aria-checked')).toBe('true')
		expect(wrapper.find('.move-template__example').text()).toBe('Zoo/19700101_Zoo_1.JPG')
		expect(wrapper.findAll('.move-template__example .move-template__job').map((job) => job.text())).toEqual(['Zoo', 'Zoo'])
		expect(wrapper.findAll('.new-name__new').map((name) => name.text())).toEqual(['19700101_Zoo_1', '19700101_Zoo_2'])
		wrapper.unmount()
	})

	// spec: MOVE-004.25
	it('remembers the template for the next move unless the switch is turned off', async () => {
		const { wrapper, moving } = await openOnTwo()
		const remember = wrapper.find<HTMLInputElement>('.move-template__remember input')

		expect(wrapper.find('.move-template__remember').text()).toBe('Remember as my template for the next move')
		expect(remember.element.checked).toBe(true)
		await remember.setValue(false)

		expect(moving.template.remember.value).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-004.26
	it('edits a custom template, a token at the caret or before .{ext}, and previews three photos', async () => {
		const mounted = mountDialogs({ template: '{name}.{ext}' })
		const { wrapper, moving, pictures } = mounted
		moving.open(pictures.value)
		await flushPromises()

		await presetOf(wrapper, 'Custom').trigger('click')
		expect(presetOf(wrapper, 'Custom').attributes('aria-checked')).toBe('true')
		expect(field(wrapper).element.value).toBe('{name}.{ext}')
		const token = (text: string) => wrapper.findAll('.move-template__token').find((chip) => chip.text() === text)!

		field(wrapper).element.setSelectionRange(6, 6)
		await token('{number}').trigger('click')
		expect(field(wrapper).element.value).toBe('{name}{number}.{ext}')
		field(wrapper).element.setSelectionRange(20, 20)
		await token('{job}').trigger('click')
		expect(field(wrapper).element.value).toBe('{name}{number}{job}.{ext}')

		await field(wrapper).setValue('{name}_{seq:2}.{ext}')
		expect(wrapper.findAll('.move-template__preview li').map((row) => row.text())).toEqual([
			'IMG_1IMG_1_01.JPGIMG_1_01.CR3',
			'IMG_2IMG_2_02.JPG',
			'sunsetsunset_03.JPG',
		])
		wrapper.unmount()
	})

	// spec: MOVE-004.26
	it('shows an invalid template with a caret under its problem and names it when Move is pressed', async () => {
		const { wrapper, moving } = await openOnTwo()
		await presetOf(wrapper, 'Custom').trigger('click')
		moving.choose('/Out')
		await flushPromises()

		await field(wrapper).setValue('{name} .{ext}')
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toBe('{name} .{ext}\n      ^ Whitespace is not allowed; use - or _')
		expect(wrapper.find('.move-template__preview').exists()).toBe(false)
		expect(wrapper.find('.new-names__empty').text()).toBe('Fix the name template to see the new names.')
		expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
		await confirmButton(wrapper).trigger('click')
		expect(wrapper.find('.move-dialog__missing').text()).toBe('Fix the name template first.')
		wrapper.unmount()
	})
})
