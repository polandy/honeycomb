// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderMenu from '../../../src/components/FolderMenu.vue'
import RejectsCardLine from '../../../src/components/RejectsCardLine.vue'
import { PERMISSION_UPDATE } from '../../../src/logic/folder-row.ts'
import { PERMISSION_DELETE } from '../../../src/logic/library-rejects.ts'
import { row } from '../logic/folder-fixtures.ts'
import { DialogStub } from './stubs.ts'

const MB = 1024 * 1024
const ROWS = [row({ fileId: 1, photos: 10, bytes: 10 * MB, rejected: 4 }), row({ fileId: 2, photos: 10, bytes: 20 * MB, rejected: 1 })]

describe('RejectsCardLine', () => {
	// spec: DELETE-005.1
	it('names the rejects of the level with their estimated size and offers the delete', async () => {
		const wrapper = mount(RejectsCardLine, { props: { rows: ROWS } })

		expect(wrapper.find('.rejects-line__text').text()).toBe('5 rejected photos · about 6 MB in 2 folders')
		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('delete')).toHaveLength(1)
	})

	// spec: DELETE-005.1
	it('says there is nothing to delete without rejects', () => {
		const wrapper = mount(RejectsCardLine, { props: { rows: [row({ rejected: 0 })] } })

		expect(wrapper.text()).toBe('No rejected photos here.')
		expect(wrapper.find('button').exists()).toBe(false)
	})

	// spec: DELETE-005.3
	it('shows the lock line instead of the button when the originals are protected', () => {
		const wrapper = mount(RejectsCardLine, { props: { rows: ROWS, originalsProtected: true } })

		expect(wrapper.text()).toContain('Your admin protects the originals: honeycomb does not delete or move photos here. Flags still save.')
		expect(wrapper.find('button').exists()).toBe(false)
	})
})

describe('FolderMenu delete rejected', () => {
	function menu(overrides: Parameters<typeof row>[0], originalsProtected = false) {
		return mount(FolderMenu, { props: { row: row(overrides), originalsProtected }, global: { stubs: { NcDialog: DialogStub } } })
	}

	// spec: DELETE-005.2
	it('offers the folder\'s rejects only with rejects, delete permission and unprotected originals', async () => {
		const offered = menu({ rejected: 96, permissions: PERMISSION_UPDATE | PERMISSION_DELETE })
		const entry = offered.findAll('button').find((each) => each.text() === 'Delete 96 rejected…')
		expect(entry).toBeDefined()
		await entry!.trigger('click')
		expect(offered.emitted('deleteRejects')).toHaveLength(1)

		expect(menu({ rejected: 0, permissions: PERMISSION_UPDATE | PERMISSION_DELETE }).text()).not.toContain('rejected…')
		expect(menu({ rejected: 5, permissions: PERMISSION_UPDATE }).text()).not.toContain('rejected…')
		expect(menu({ rejected: 5, permissions: PERMISSION_UPDATE | PERMISSION_DELETE }, true).text()).not.toContain('rejected…')
	})
})
