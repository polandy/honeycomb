// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import DownloadButton from '../../../src/components/DownloadButton.vue'

enableAutoUnmount(afterEach)

function mountButton(props: { blocked?: string | null, busy?: boolean } = {}) {
	return mount(DownloadButton, { props: { blocked: null, busy: false, ...props } })
}

describe('DownloadButton', () => {
	// spec: DOWNLOAD-001.12
	// spec: DOWNLOAD-001.16
	it('is one Download button, no menu and no sidecar choice, and emits the download', async () => {
		const wrapper = mountButton()
		const buttons = wrapper.findAll('button')

		expect(buttons.map((button) => button.text())).toEqual(['Download'])
		await buttons[0]!.trigger('click')
		expect(wrapper.emitted('download')).toEqual([[]])
	})

	// spec: DOWNLOAD-001.12
	// spec: APP-002.14
	it('says why there is nothing to download and stays focusable', () => {
		const { 'aria-disabled': ariaDisabled, 'data-tip': tip, disabled } = mountButton({ blocked: 'No photo selected' }).get('button').attributes()

		expect({ ariaDisabled, tip, disabled }).toEqual({ ariaDisabled: 'true', tip: 'Download: No photo selected', disabled: undefined })
	})

	// spec: DOWNLOAD-001.15
	it('shows the busy trigger instead of the menu while the download is prepared', () => {
		const wrapper = mountButton({ busy: true })
		const button = wrapper.get('button')

		expect(button.text()).toBe('Preparing the download…')
		expect(button.attributes()).toMatchObject({ 'aria-busy': 'true', 'aria-disabled': 'true' })
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(true)
	})
})
