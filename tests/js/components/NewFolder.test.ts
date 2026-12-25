// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import NewFolder from '../../../src/components/NewFolder.vue'
import { FolderCreateError } from '../../../src/api/index.ts'

type Create = (parent: string, name: string) => Promise<{ name: string, path: string }>

function mountField(parent = '/Photos', create: Create = async (p, name) => ({ name, path: `${p}/${name}` })) {
	const spy = vi.fn(create)
	const wrapper = mount(NewFolder, { props: { parent, create: spy }, attachTo: document.body })
	return { wrapper, spy }
}

const field = (wrapper: ReturnType<typeof mountField>['wrapper']) => wrapper.find<HTMLInputElement>('input')
const button = (wrapper: ReturnType<typeof mountField>['wrapper'], name: string) => wrapper.findAll('button').find((each) => each.text() === name)!

async function open(wrapper: ReturnType<typeof mountField>['wrapper'], name = '') {
	await button(wrapper, 'New folder').trigger('click')
	await field(wrapper).setValue(name)
}

describe('NewFolder', () => {
	// spec: MOVE-005.13
	it('creates the folder below the parent on Enter and tells where', async () => {
		const { wrapper, spy } = mountField()
		await open(wrapper, 'Wedding')
		expect(wrapper.text()).toContain('New folder in Photos')

		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await flushPromises()

		expect(spy).toHaveBeenCalledExactlyOnceWith('/Photos', 'Wedding')
		expect(wrapper.emitted('created')).toEqual([[{ parent: '/Photos', path: '/Photos/Wedding' }]])
		expect(wrapper.find('input').exists()).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-005.13
	it('creates on Create and trims nothing it was not given', async () => {
		const { wrapper, spy } = mountField()
		await open(wrapper, 'A b')

		await button(wrapper, 'Create').trigger('click')
		await flushPromises()

		expect(spy).toHaveBeenCalledExactlyOnceWith('/Photos', 'A b')
		wrapper.unmount()
	})

	// spec: MOVE-005.14
	it('creates in the root when no folder is highlighted, and Escape cancels without a request', async () => {
		const { wrapper, spy } = mountField('')
		await open(wrapper, 'Typed')
		expect(wrapper.text()).toContain('New folder in the root')

		await field(wrapper).trigger('keydown', { key: 'Escape' })
		expect(wrapper.find('input').exists()).toBe(false)
		expect(spy).not.toHaveBeenCalled()

		await open(wrapper, 'Top')
		expect(field(wrapper).element.value).toBe('Top')
		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await flushPromises()
		expect(spy).toHaveBeenCalledExactlyOnceWith('', 'Top')
		expect(wrapper.emitted('created')).toEqual([[{ parent: '', path: '/Top' }]])
		wrapper.unmount()
	})

	// spec: MOVE-005.14
	it('starts empty again after a cancel', async () => {
		const { wrapper } = mountField()
		await open(wrapper, 'Typed')
		await button(wrapper, 'Cancel').trigger('click')
		await button(wrapper, 'New folder').trigger('click')

		expect(field(wrapper).element.value).toBe('')
		wrapper.unmount()
	})

	// spec: MOVE-005.15
	it.each([
		['', 'Enter a name for the folder.'],
		['a/b', 'This name is not allowed: no / \\ : * ? " < > |, and no dot or space at its start or space at its end.'],
	])('tells the problem of %j, disables Create and sends nothing', async (name, message) => {
		const { wrapper, spy } = mountField()
		await open(wrapper, name)

		expect(wrapper.find('[role="alert"]').text()).toBe(message)
		expect(button(wrapper, 'Create').attributes('aria-disabled')).toBe('true')
		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await flushPromises()
		expect(spy).not.toHaveBeenCalled()
		expect(wrapper.emitted('created')).toBeUndefined()
		wrapper.unmount()
	})

	// spec: MOVE-005.16
	it.each([
		['exists', 'A folder with this name already exists here.'],
		['gone', 'The folder is gone. Close this list and open it again.'],
		['not-writable', 'You may not create folders here.'],
		['invalid', 'This name is not allowed: no / \\ : * ? " < > |, and no dot or space at its start or space at its end.'],
	] as const)('keeps the field open and says %s', async (reason, message) => {
		const { wrapper } = mountField('/Photos', async () => {
			throw new FolderCreateError(reason)
		})
		await open(wrapper, 'Taken')

		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toBe(message)
		expect(field(wrapper).element.value).toBe('Taken')
		expect(wrapper.emitted('created')).toBeUndefined()
		wrapper.unmount()
	})

	// spec: MOVE-005.16
	it('clears the message when the name changes and says a general failure without its text', async () => {
		const { wrapper } = mountField('/Photos', async () => {
			throw new Error('SQLSTATE[HY000] secret')
		})
		await open(wrapper, 'Taken')
		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toBe('Could not create the folder.')
		await field(wrapper).setValue('Other')
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-005.13
	it('sends one request for a double Enter', async () => {
		let settle = () => {}
		const { wrapper, spy } = mountField('/Photos', (parent, name) => new Promise((resolve) => {
			settle = () => resolve({ name, path: `${parent}/${name}` })
		}))
		await open(wrapper, 'Once')

		await field(wrapper).trigger('keydown', { key: 'Enter' })
		await field(wrapper).trigger('keydown', { key: 'Enter' })
		settle()
		await flushPromises()

		expect(spy).toHaveBeenCalledOnce()
		wrapper.unmount()
	})
})
