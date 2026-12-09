// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import DownloadMenu from '../../../src/components/DownloadMenu.vue'
import { ActionsStub } from './stubs.ts'

enableAutoUnmount(afterEach)

function mountMenu(props: { disabled?: boolean, busy?: boolean } = {}) {
	return mount(DownloadMenu, { props: { disabled: false, busy: false, ...props }, global: { stubs: { NcActions: ActionsStub } } })
}

describe('DownloadMenu', () => {
	// spec: DOWNLOAD-001.12
	it('offers Download and Download with sidecars, and emits which', async () => {
		const wrapper = mountMenu()
		const entries = wrapper.findAllComponents(NcActionButton)

		expect(wrapper.find('[data-actions]').attributes('data-actions')).toBe('Download')
		expect(entries.map((entry) => entry.text())).toEqual(['Download', 'Download with sidecars'])
		await entries[0]!.find('button').trigger('click')
		await entries[1]!.find('button').trigger('click')
		expect(wrapper.emitted('download')).toEqual([[false], [true]])
	})

	// spec: DOWNLOAD-001.15
	it('shows the busy trigger instead of the menu while the download is prepared', () => {
		const wrapper = mountMenu({ busy: true })
		const button = wrapper.get('button')

		expect(wrapper.find('[data-actions]').exists()).toBe(false)
		expect(button.text()).toBe('Preparing the download…')
		expect(button.attributes()).toMatchObject({ 'aria-busy': 'true', 'aria-disabled': 'true' })
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(true)
	})
})
