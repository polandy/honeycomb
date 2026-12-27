// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'
import { DialogStub } from './stubs.ts'

const MARK = TRANSLATED_MARK

const CHECKBOX = '<input type="checkbox">'

function mountDialog(props: Record<string, unknown> = {}, body = '<p>Body</p>') {
	return mount(ConfirmDialog, {
		props: { title: 'Choose folders', confirmLabel: 'Cull 2 folders', ...props },
		slots: { default: body },
		global: { stubs: { NcDialog: DialogStub } },
	})
}

describe('ConfirmDialog', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	it('shows the title, the body and the confirm button', () => {
		const wrapper = mountDialog()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Choose folders')
		expect(wrapper.text()).toContain('Body')
		expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['Cull 2 folders'])
	})

	// spec: SELFOLDERS-006.15
	it('reserves the room of the widest label, and none without one', () => {
		const reserved = (props = {}) => mountDialog(props).find('.confirm-dialog__label').attributes('data-widest')

		expect(reserved({ confirmWidest: 'Cull 12 folders' })).toBe('Cull 12 folders')
		expect(reserved()).toBeUndefined()
	})

	it('orders the footer Back, Cancel, then the confirm button', () => {
		const wrapper = mountDialog({ back: true, cancel: true })

		expect(wrapper.findAll('button').map((button) => button.text())).toEqual([`${MARK}Back`, `${MARK}Cancel`, 'Cull 2 folders'])
	})

	it.each([['back', 0], ['cancel', 1], ['confirm', 2]] as const)('emits %s when its button is pressed', async (event, index) => {
		const wrapper = mountDialog({ back: true, cancel: true })

		await wrapper.findAll('button')[index]!.trigger('click')

		expect(Object.keys(wrapper.emitted())).toContain(event)
	})

	it('makes the confirm button secondary on request, primary by default', () => {
		const confirmVariant = (props: Record<string, unknown>) => mountDialog(props).findAllComponents(NcButton).at(-1)!.props('variant')

		expect(confirmVariant({})).toBe('primary')
		expect(confirmVariant({ secondary: true })).toBe('secondary')
	})

	// spec: DELETE-002.36
	it('draws a destructive confirm button solid, and plain confirm buttons without that class', () => {
		const confirm = (props: Record<string, unknown>) => mountDialog(props).findAllComponents(NcButton).at(-1)!.classes()

		expect(confirm({ danger: true })).toContain('confirm-dialog__confirm--danger')
		expect(confirm({})).not.toContain('confirm-dialog__confirm--danger')
	})

	// spec: DELETE-002.20
	it('puts the focus on Cancel on request', async () => {
		const wrapper = mount(ConfirmDialog, { props: { title: 'T', confirmLabel: 'Delete', cancel: true, danger: true, focusCancel: true }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
		await nextTick()

		expect(document.activeElement?.textContent?.trim()).toBe(`${MARK}Cancel`)
		wrapper.unmount()
	})

	// spec: DELETE-005.9
	it('puts the focus on Cancel when a later step asks for it', async () => {
		const wrapper = mount(ConfirmDialog, { props: { title: 'T', confirmLabel: 'Continue', cancel: true }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
		await nextTick()
		expect(document.activeElement?.textContent?.trim()).not.toBe(`${MARK}Cancel`)

		await wrapper.setProps({ confirmLabel: 'Move 5 files to trash', danger: true, focusCancel: true })
		await nextTick()

		expect(document.activeElement?.textContent?.trim()).toBe(`${MARK}Cancel`)
		wrapper.unmount()
	})

	it('blocks the confirm button with the reason it is given', () => {
		const confirm = mountDialog({ confirmBlocked: 'Pick a folder first' }).find('button')

		expect(confirm.attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip-reason': 'Pick a folder first' })
	})

	// spec: DELETE-002.13, MOVE-004.17
	it('shows how many photos are done of all while a send runs, and nothing otherwise', () => {
		const bar = mountDialog({ progress: { done: 50, total: 120 } }).find('[role="progressbar"]')

		expect(bar.attributes()).toMatchObject({ 'aria-valuenow': '50', 'aria-valuemax': '120', 'aria-label': expect.stringMatching(/^\[de\] .*50 of 120 photos$/), 'aria-valuetext': expect.stringMatching(/^\[de\] .*50 of 120 photos$/) })
		const text = mountDialog({ progress: { done: 50, total: 120 } }).text()
		expect(text).toContain('50 of 120 photos')
		expect(text).not.toContain('sent')
		expect(mountDialog({ progress: null }).find('[role="progressbar"]').exists()).toBe(false)
	})

	// spec: APP-001.23
	it('can be closed by its close button, Escape and the backdrop only when it can be cancelled', () => {
		expect(mountDialog({ cancel: true }).find('[role="dialog"]').attributes()).toMatchObject({ 'data-no-close': 'false', 'data-close-outside': 'true' })
		expect(mountDialog().find('[role="dialog"]').attributes()).toMatchObject({ 'data-no-close': 'true', 'data-close-outside': 'false' })
	})

	it('emits cancel when the dialog closes', () => {
		const wrapper = mountDialog({ cancel: true })

		wrapper.findComponent(DialogStub).vm.$emit('closing')

		expect(wrapper.emitted('cancel')).toHaveLength(1)
	})

	// spec: APP-001.16
	it.each([['checkbox', 1], ['radio', 1], ['text', 0]])('emits cancel on Escape from a %s input %i times', async (type, times) => {
		const wrapper = mountDialog({ cancel: true }, `<input type="${type}">`)

		await wrapper.find('input').trigger('keydown', { key: 'Escape' })

		expect(wrapper.emitted('cancel') ?? []).toHaveLength(times)
	})

	// spec: APP-001.16
	it.each([['without Cancel', false], ['with Cancel', true]])('emits cancel once on Escape when closable, %s', async (_label, cancel) => {
		const wrapper = mountDialog({ closable: true, cancel }, CHECKBOX)

		await wrapper.find('input').trigger('keydown', { key: 'Escape' })

		expect(wrapper.emitted('cancel')).toHaveLength(1)
	})

	// spec: APP-001.16
	it('stays open on Escape from a checkbox without Cancel, and on another key', async () => {
		const uncancellable = mountDialog({}, CHECKBOX)
		const cancellable = mountDialog({ cancel: true }, CHECKBOX)

		await uncancellable.find('input').trigger('keydown', { key: 'Escape' })
		await cancellable.find('input').trigger('keydown', { key: 'Enter' })

		expect(uncancellable.emitted('cancel')).toBeUndefined()
		expect(cancellable.emitted('cancel')).toBeUndefined()
	})

	it('opens in the body, or inside the given container', () => {
		const container = (props: Record<string, unknown>) => mountDialog(props).find('[role="dialog"]').attributes('data-container')

		expect(container({})).toBe('body')
		expect(container({ container: '.photo-loupe' })).toBe('.photo-loupe')
	})

	it('renders no text that bypasses the catalogue', () => {
		const wrapper = shallowMount(ConfirmDialog, {
			props: { title: `${MARK}Title`, confirmLabel: `${MARK}Confirm`, back: true, cancel: true },
			global: { renderStubDefaultSlot: true, stubs: { NcDialog: DialogStub, ModalPanel: false } },
		})

		expect(wrapper.html()).toContain(`${MARK}Back`)
		expect(untranslatedText(wrapper.element as Element)).toEqual([])
	})
})
