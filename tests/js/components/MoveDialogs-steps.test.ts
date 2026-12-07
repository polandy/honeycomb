// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { confirmButton, mountDialogs } from './mount-move-dialogs.ts'

/** The dialogs over `template` with the recent job code `Zoo`, open on the pair and the single. */
async function openOnTwo(template = '{name}.{ext}', recent = ['/Out']) {
	const mounted = mountDialogs({ template, recent })
	mounted.settings.value = { ...mounted.settings.value, moveJobCodes: ['Zoo'] }
	mounted.moving.open([mounted.pair, mounted.single])
	await flushPromises()
	return mounted
}

type Wrapper = Awaited<ReturnType<typeof openOnTwo>>['wrapper']

const buttonOf = (wrapper: Wrapper, label: string) => wrapper.findAll('[role="dialog"] button').find((button) => button.text() === label)!
const presetOf = (wrapper: Wrapper, label: string) => wrapper.findAll('.move-template__chip').find((chip) => chip.text() === label)!
const folderPreset = (wrapper: Wrapper, label: string) => wrapper.findAll('.move-folder__preset').find((row) => row.find('.move-folder__label').text() === label)!
const field = (wrapper: Wrapper) => wrapper.find<HTMLInputElement>('.move-template__field')

/** Opens Advanced as a click on its summary does, which fires `toggle`. */
async function openAdvanced(wrapper: Wrapper) {
	const advanced = wrapper.find<HTMLDetailsElement>('.move-folder__advanced')
	advanced.element.open = true
	await advanced.trigger('toggle')
}

describe('MoveDialogs: steps', () => {
	// spec: MOVE-004.24
	it('shows one step at a time under the step bar, Next and Back keeping every input', async () => {
		const { wrapper, moving } = await openOnTwo()
		const current = () => wrapper.find('.move-steps [aria-current="step"]').text()

		expect(wrapper.findAll('.move-steps__step').map((step) => step.text())).toEqual(['1Destination', '2New names', '3Confirm'])
		expect(current()).toBe('1Destination')
		expect(wrapper.find('.move-destination').exists()).toBe(true)
		expect(wrapper.find('.move-names').exists()).toBe(false)
		expect(buttonOf(wrapper, 'Back')).toBeUndefined()
		expect(confirmButton(wrapper).text()).toBe('Next: new names')

		await confirmButton(wrapper).trigger('click')
		expect(current()).toBe('2New names')
		expect(wrapper.find('.move-destination').exists()).toBe(false)
		expect(confirmButton(wrapper).text()).toBe('Next: confirm')
		await confirmButton(wrapper).trigger('click')
		expect(current()).toBe('3Confirm')
		expect(confirmButton(wrapper).text()).toBe('Move 3 files')

		await buttonOf(wrapper, 'Back').trigger('click')
		expect(current()).toBe('2New names')
		await wrapper.findAll('.move-steps__step')[0]!.trigger('click')
		expect(current()).toBe('1Destination')
		expect(moving.target.value).toBe('/Out')
		expect(moving.jobCode.code.value).toBe('Zoo')
		wrapper.unmount()
	})

	// spec: MOVE-004.30
	it('says nothing before Next, then names the missing folder and opens its step', async () => {
		const { wrapper, moving, sent } = await openOnTwo('{name}.{ext}', [])
		moving.go(2)
		await flushPromises()
		expect(wrapper.find('.move-dialog__missing').exists()).toBe(false)

		await confirmButton(wrapper).trigger('click')

		expect(sent).toEqual([])
		expect(wrapper.find('.move-steps [aria-current="step"]').text()).toBe('1Destination')
		expect(wrapper.find('.move-dialog__missing').text()).toBe('Choose a folder first.')
		wrapper.unmount()
	})
})

describe('MoveDialogs: folder pattern', () => {
	// spec: MOVE-004.25
	it('offers the folder presets with their example for the first photo and follows one', async () => {
		const { wrapper, moving } = await openOnTwo()

		expect(wrapper.findAll('.move-folder__preset').map((row) => [row.find('.move-folder__label').text(), row.find('.move-folder__example').text(), row.find('input').element.checked])).toEqual([
			['Year / Day and job', '1970/1970-01-01_Zoo/', false],
			['Year / Month / Job', '1970/01/Zoo/', false],
			['Job only', 'Zoo/', false],
			['Directly in this folder', '', true],
		])
		await folderPreset(wrapper, 'Job only').find('input').setValue(true)
		await flushPromises()

		expect(moving.template.folder.value).toBe('{job}')
		expect(wrapper.findAll('.move-landing__name').map((name) => name.text())).toEqual(['Out', 'Zoo'])
		wrapper.unmount()
	})

	// spec: MOVE-004.26
	it('edits the folder pattern under Advanced, names its problem and says it on Next', async () => {
		const { wrapper, moving } = await openOnTwo()
		const advanced = wrapper.find('.move-folder__advanced')
		expect(advanced.find('summary').text()).toBe('Advanced: edit the folder pattern')
		expect(advanced.find('.move-folder__field').exists()).toBe(false)

		await openAdvanced(wrapper)
		await advanced.find<HTMLInputElement>('.move-folder__field').setValue('{job}/')
		await flushPromises()

		expect(wrapper.find('.move-folder__custom').text()).toBe('Custom pattern in use')
		expect(advanced.find('[role="alert"]').text()).toContain('^')
		await confirmButton(wrapper).trigger('click')
		expect(moving.step.value).toBe(1)
		expect(wrapper.find('.move-dialog__missing').text()).toBe('Fix the folder pattern first.')
		wrapper.unmount()
	})
	// spec: MOVE-004.26
	it('puts a folder token at the caret, offers no {name} and keeps the caret after the token', async () => {
		const { wrapper, moving } = await openOnTwo()
		await openAdvanced(wrapper)
		const input = wrapper.find<HTMLInputElement>('.move-folder__field')
		const tokens = wrapper.findAll('.move-folder .move-template__token')
		const token = (text: string) => tokens.find((chip) => chip.text() === text)!
		await input.setValue('ab')

		expect(tokens.map((chip) => chip.text())).not.toContain('{name}')
		input.element.setSelectionRange(1, 1)
		await token('{job}').trigger('click')
		await flushPromises()

		expect(moving.template.folder.value).toBe('a{job}b')
		expect(input.element.selectionStart).toBe(6)
		wrapper.unmount()
	})
})

describe('MoveDialogs: file pattern', () => {
	// spec: MOVE-004.25
	it('offers the file presets and Custom pattern and follows a preset in the new names', async () => {
		const { wrapper, moving } = await openOnTwo()
		moving.go(2)
		await flushPromises()

		expect(wrapper.findAll('.move-template__chip').map((chip) => [chip.text(), chip.attributes('aria-checked')])).toEqual([
			['Date, time, job, number', 'false'],
			['Keep names', 'true'],
			['Job and sequence', 'false'],
			['Custom pattern', 'false'],
		])
		await presetOf(wrapper, 'Job and sequence').trigger('click')
		await flushPromises()

		expect(presetOf(wrapper, 'Job and sequence').attributes('aria-checked')).toBe('true')
		expect(wrapper.findAll('.new-name__new').map((name) => name.text())).toEqual(['Zoo_001_1', 'Zoo_002_2'])
		expect(wrapper.findAll('.new-name__job').map((job) => job.text())).toEqual(['Zoo', 'Zoo'])
		wrapper.unmount()
	})

	// spec: MOVE-004.26
	it('puts a token at the caret or before .{ext}, and names a / in the file pattern on Next', async () => {
		const { wrapper, moving } = await openOnTwo()
		moving.go(2)
		await flushPromises()
		await presetOf(wrapper, 'Custom pattern').trigger('click')
		const token = (text: string) => wrapper.findAll('.move-template__token').find((chip) => chip.text() === text)!

		expect(field(wrapper).element.value).toBe('{name}.{ext}')
		field(wrapper).element.setSelectionRange(6, 6)
		await token('{number}').trigger('click')
		expect(field(wrapper).element.value).toBe('{name}{number}.{ext}')
		field(wrapper).element.setSelectionRange(20, 20)
		await token('{job}').trigger('click')
		expect(field(wrapper).element.value).toBe('{name}{number}{job}.{ext}')

		await field(wrapper).setValue('a/{name}.{ext}')
		await flushPromises()
		expect(wrapper.find('.move-names [role="alert"]').text()).toBe('a/{name}.{ext}\n ^ A file name cannot contain /; use the folder pattern')
		expect(wrapper.find('.new-names__empty').text()).toBe('Fix the file name pattern to see the new names.')
		await confirmButton(wrapper).trigger('click')
		expect(moving.step.value).toBe(2)
		expect(wrapper.find('.move-dialog__missing').text()).toBe('Fix the file name pattern first.')
		wrapper.unmount()
	})

	// spec: MOVE-004.25
	it('remembers the patterns unless the switch on Confirm is turned off', async () => {
		const { wrapper, moving } = await openOnTwo()
		moving.go(3)
		await flushPromises()
		const remember = wrapper.find<HTMLInputElement>('.move-confirm__remember input')

		expect(remember.element.checked).toBe(true)
		await remember.setValue(false)

		expect(moving.template.remember.value).toBe(false)
		wrapper.unmount()
	})
})
