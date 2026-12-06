// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ResumePosition } from '../../src/logic/resume-position.ts'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeList, MARK, mountScreen, OPEN } from './folders-screen-fixture.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'

const SET = { paths: ['/Photos/2019/Trip'], subfolders: false }
const position = (decided: number, total: number): ResumePosition => ({ folderSet: SET, fileId: 5, decided, total })
const card = (wrapper: ReturnType<typeof mountScreen>) => wrapper.find('.continue-card')

describe('FoldersScreen: Continue', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		document.body.replaceChildren()
	})

	// spec: FOLDERS-007.26
	it('names the last folder set and its progress and continues it with the one button', () => {
		const wrapper = mountScreen(fakeList([OPEN]), ['/Photos'], null, true, false, position(12, 40))
		const button = card(wrapper).find('button')

		expect(card(wrapper).text()).toContain('Trip')
		expect(card(wrapper).text()).toContain(`${MARK}12 of 40 photos decided`)
		expect(button.text()).toBe(`${MARK}Continue`)
		void button.trigger('click')
		expect(wrapper.emitted('continue')).toEqual([[]])
	})

	// spec: FOLDERS-007.26
	it.each([
		['no position', null],
		['everything decided', position(40, 40)],
		['an empty folder set', position(0, 0)],
	])('shows no card for %s', (_case, last) => {
		expect(card(mountScreen(fakeList([OPEN]), ['/Photos'], null, true, false, last)).exists()).toBe(false)
	})

	// spec: FOLDERS-007.26
	it('shows no card below the start level', async () => {
		const wrapper = mountScreen(fakeList([OPEN]), ['/Photos'], null, true, false, position(12, 40))
		await wrapper.find('.folder-row').trigger('click')

		expect(wrapper.find('.folder-breadcrumb').findAll('.folder-breadcrumb__crumb').length).toBeGreaterThan(1)
		expect(card(wrapper).exists()).toBe(false)
	})
})
