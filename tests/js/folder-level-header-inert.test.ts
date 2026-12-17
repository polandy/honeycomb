// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderLevelHeader from '../../src/components/FolderLevelHeader.vue'

function header(hidden: boolean) {
	return mount(FolderLevelHeader, {
		props: { tree: [], level: null, root: null, atStart: true, meta: '', includeSubfolders: true, loading: false, hidden },
	}).find('.folder-level-header')
}

describe('FolderLevelHeader hidden', () => {
	// spec: FOLDERS-009.31
	it('is inert while slid out of view, so its controls take no focus', () => {
		const slid = header(true)
		expect(slid.classes()).toContain('folder-level-header--hidden')
		expect(slid.attributes('inert')).toBeDefined()
	})

	// spec: FOLDERS-009.31
	it('is not inert while shown', () => {
		expect(header(false).attributes('inert')).toBeUndefined()
	})
})
