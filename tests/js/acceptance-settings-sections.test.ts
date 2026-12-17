// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SettingsDialog from '../../src/components/SettingsDialog.vue'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { SETTINGS_SECTIONS } from '../acceptance/settings-sections.ts'
import { AppSettingsDialogStub, AppSettingsSectionStub } from './components/stubs.ts'

describe('acceptance SETTINGS_SECTIONS', () => {
	it('names every section the settings dialog shows without protected originals, in its order', () => {
		const wrapper = mount(SettingsDialog, {
			props: { open: true, settings: DEFAULT_SETTINGS, gestureGuideSeen: false, admin: false, listFolders: async () => [], check: async () => true, originalsProtected: false, clearCache: async () => {}, cleanUp: async () => {}, copyVersion: async () => {} },
			global: { stubs: { NcAppSettingsDialog: AppSettingsDialogStub, NcAppSettingsSection: AppSettingsSectionStub, FolderTree: true } },
		})

		expect(wrapper.findAll('section').map((section) => section.find('h3').text())).toEqual(SETTINGS_SECTIONS)
	})
})
