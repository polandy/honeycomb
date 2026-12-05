// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ListFailedState from '../../../src/components/ListFailedState.vue'
import NoFolderState from '../../../src/components/NoFolderState.vue'

enableAutoUnmount(afterEach)

const button = (wrapper: ReturnType<typeof mount>, name: string) => wrapper.findAll('button').find((each) => each.text() === name)

describe('ListFailedState', () => {
	// spec: APP-001.28
	it('names the failure and offers to try again or choose a folder', async () => {
		const wrapper = mount(ListFailedState, { props: { text: 'Could not open Photos' } })

		expect(wrapper.text()).toContain('Could not open Photos')
		expect(wrapper.text()).not.toContain('No folder chosen')
		await button(wrapper, 'Try again')!.trigger('click')
		await button(wrapper, 'Choose a folder…')!.trigger('click')

		expect(wrapper.emitted('retry')).toHaveLength(1)
		expect(wrapper.emitted('chooseFolder')).toHaveLength(1)
	})
})

describe('NoFolderState', () => {
	// spec: APP-001.28
	it('asks for a folder and emits chooseFolder', async () => {
		const wrapper = mount(NoFolderState)

		expect(wrapper.text()).toContain('No folder chosen')
		await button(wrapper, 'Choose a folder…')!.trigger('click')

		expect(wrapper.emitted('chooseFolder')).toHaveLength(1)
	})
})
