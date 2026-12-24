// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CopySettingsDialog from '../../../src/edit/CopySettingsDialog.vue'
import { defaultSelection } from '../../../src/logic/edit/copy-selection.ts'
import { exposed, NO_CHANGE } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()

/** The dialog over a photo with +0.50 exposure, with its rows by name. */
function mountDialog(props: Record<string, unknown> = {}) {
	const { wrapper } = mountWithEdit(CopySettingsDialog, { settings: exposed(0.5), source: { kind: 'rendered' }, name: 'DSC_0412', selection: defaultSelection(), size: { width: 600, height: 400 }, ...props })
	const level = () => (wrapper.find('.copy-settings__settings').exists() ? wrapper.get('.copy-settings__settings') : wrapper.get('.copy-settings__groups'))
	const rows = () => level().findAll('[role=checkbox]').map((row) => `${row.text()} ${row.attributes('aria-checked')}`)
	const row = (name: string) => level().findAll<HTMLElement>('[role=checkbox]').find((each) => each.text().startsWith(name))!
	const button = (name: string) => wrapper.findAll<HTMLElement>('button').find((each) => each.attributes('aria-label') === name)!
	const chevron = (group: string) => button(`Choose the settings of ${group}`)
	const select = () => wrapper.get<HTMLSelectElement>('select')
	const confirm = () => button('Copy the checked settings')
	const copied = () => wrapper.emitted<[ReadonlySet<string>]>('copy')?.map(([selection]) => [...selection])
	return { wrapper, rows, row, button, chevron, select, confirm, copied }
}

describe('the first level', () => {
	// spec: EDIT-006.1
	it('opens with the defaults, the counts and the photo\'s name', () => {
		const { wrapper, rows, select } = mountDialog()

		expect(rows()).toEqual(['Crop0/2 false', 'Light6/6 true', 'Colour5/5 true', 'Effects4/4 true', 'Detail true', 'Geometry0/2 false'])
		expect(wrapper.get('[role=dialog]').attributes('name')).toBe('Copy settings')
		expect(wrapper.get('.copy-settings__lead').text()).toBe('From DSC_0412. Paste and Copy to next apply only what is checked.')
		expect(select().element.value).toBe('custom')
		expect(wrapper.findAll('.copy-group__open').map((each) => each.attributes('aria-label'))).toEqual(['Crop', 'Light', 'Colour', 'Effects', 'Geometry'].map((group) => `Choose the settings of ${group}`))
	})

	// spec: EDIT-006.1
	it('opens with the remembered selection', () => {
		const { rows } = mountDialog({ selection: new Set(['exposure', 'crop', 'straighten']) })

		expect(rows()).toEqual(['Crop2/2 true', 'Light1/6 mixed', 'Colour0/5 false', 'Effects0/4 false', 'Detail false', 'Geometry0/2 false'])
	})

	it('shows the groups of a RAW picture', () => {
		const { rows } = mountDialog({ source: { kind: 'raw' }, settings: NO_CHANGE })

		expect(rows()).toEqual(['Crop0/2 false', 'Light6/6 true', 'Colour4/4 true', 'Effects4/4 true', 'Detail2/2 true', 'Geometry0/2 false', 'Profile true'])
	})

	// spec: EDIT-006.2
	it('checks a mixed group with one tap and clears it with the next', async () => {
		const { row, rows } = mountDialog({ selection: new Set(['exposure']) })
		expect(row('Light').attributes('aria-checked')).toBe('mixed')

		await row('Light').trigger('click')
		expect(rows()[1]).toBe('Light6/6 true')
		await row('Light').trigger('click')
		expect(rows()[1]).toBe('Light0/6 false')
	})

	// spec: EDIT-006.4
	it('checks all, the modified settings or none by the Select menu, and says Custom for any other choice', async () => {
		const { select, rows, row, copied, confirm } = mountDialog()
		await select().setValue('all')
		expect(rows().every((text) => text.endsWith('true'))).toBe(true)
		expect(select().element.value).toBe('all')
		await select().setValue('modified')
		await confirm().trigger('click')
		expect(copied()).toEqual([['exposure']])
		expect(select().element.value).toBe('modified')
		await row('Crop').trigger('click')
		expect(select().element.value).toBe('custom')
		await select().setValue('none')
		expect(rows().every((text) => text.endsWith('false'))).toBe(true)
	})

	// spec: EDIT-006.4
	it('shows None for Modified on an unedited photo', async () => {
		const { select } = mountDialog({ settings: NO_CHANGE })
		await select().setValue('modified')

		expect(select().element.value).toBe('none')
	})
})

describe('the second level', () => {
	// spec: EDIT-006.3
	it('shows each setting with its value, and the count follows on the way back', async () => {
		const { wrapper, chevron, rows, row, button } = mountDialog()
		await chevron('Light').trigger('click')
		await flushPromises()

		expect(wrapper.get('[role=dialog]').attributes('name')).toBe('Light')
		expect(wrapper.get('.copy-settings__lead').text()).toBe('6 of 6 checked')
		expect(rows()).toEqual(['Exposure+0.50 true', 'Contrast0 true', 'Highlights0 true', 'Shadows0 true', 'Whites0 true', 'Blacks0 true'])
		expect(wrapper.findAll('.copy-group__detail--changed').map((each) => each.text())).toEqual(['+0.50'])
		expect(wrapper.get('.copy-settings__groups').attributes('inert')).toBeDefined()
		expect(document.activeElement).toBe(row('Exposure').element)

		for (const name of ['Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks']) {
			await row(name).trigger('click')
		}
		expect(wrapper.get('.copy-settings__lead').text()).toBe('1 of 6 checked')
		await button('Back to all groups').trigger('click')
		await flushPromises()

		expect(rows()[1]).toBe('Light1/6 mixed')
		expect(document.activeElement).toBe(chevron('Light').element)
		expect(wrapper.get('.copy-settings__groups').attributes('inert')).toBeUndefined()
	})

	// spec: EDIT-006.3
	it('shows the values of the crop and the orientation', async () => {
		const { chevron, rows, button } = mountDialog({ settings: { ...NO_CHANGE, crop: { cx: 0, cy: 0, w: 300, h: 200, angle: -1.5 } }, orientation: 6 })
		await chevron('Crop').trigger('click')
		await flushPromises()
		expect(rows()).toEqual(['Crop frame300 × 200 false', 'Straighten−1.5° false'])
		await button('Back to all groups').trigger('click')
		await flushPromises()
		await chevron('Geometry').trigger('click')
		await flushPromises()

		expect(rows()).toEqual(['Rotate90° false', 'FlipOff false'])
	})

	// spec: EDIT-006.7
	it('confirms by Enter there too', async () => {
		const { chevron, row, copied } = mountDialog({ selection: new Set(['exposure', 'contrast']) })
		await chevron('Light').trigger('click')
		await flushPromises()
		await row('Contrast').trigger('click')
		await row('Contrast').trigger('keydown', { key: 'Enter' })

		expect(copied()).toEqual([['exposure']])
	})
})

describe('confirming', () => {
	// spec: EDIT-006.5, EDIT-006.7
	it('hands the selection over by the button and by Enter on a row, once each', async () => {
		const { confirm, row, copied, wrapper } = mountDialog({ selection: new Set(['exposure']) })
		expect(confirm().attributes()).toMatchObject({ 'data-tip': 'Copy 1 setting', 'data-tip-key': 'Enter' })
		await confirm().trigger('click')
		await row('Light').trigger('keydown', { key: 'Enter' })

		expect(copied()).toEqual([['exposure'], ['exposure']])
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	// spec: EDIT-006.6
	it('is dimmed with nothing checked, says why and copies nothing', async () => {
		const { confirm, row, copied } = mountDialog({ selection: new Set() })
		expect(confirm().attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Check at least one setting to copy' })
		await confirm().trigger('click')
		await row('Light').trigger('keydown', { key: 'Enter' })

		expect(copied()).toBeUndefined()
	})

	it('counts only settings this kind of picture has', () => {
		expect(mountDialog({ selection: new Set(['profile']) }).confirm().attributes('aria-disabled')).toBe('true')
	})

	// spec: EDIT-006.7
	it('closes without copying by Esc, the X or the backdrop', async () => {
		const { wrapper, copied, row } = mountDialog()
		await row('Light').trigger('click')
		wrapper.getComponent({ name: 'ModalPanel' }).vm.$emit('close')

		expect(wrapper.emitted('close')).toHaveLength(1)
		expect(copied()).toBeUndefined()
	})
})

describe('the focus', () => {
	// spec: EDIT-006.7
	it('starts on the first row and goes back there until the person used the dialog', async () => {
		const { row, confirm } = mountDialog()
		await flushPromises()
		expect(document.activeElement).toBe(row('Crop').element)
		confirm().element.focus()
		expect(document.activeElement).toBe(row('Crop').element)

		await row('Crop').trigger('keydown', { key: 'Tab' })
		confirm().element.focus()
		expect(document.activeElement).toBe(confirm().element)
	})
})
