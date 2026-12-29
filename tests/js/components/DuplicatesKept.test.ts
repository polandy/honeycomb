// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicateGroupDetail from '../../../src/components/DuplicateGroupDetail.vue'
import DuplicateGroupRow from '../../../src/components/DuplicateGroupRow.vue'
import { copy, file, group, keptCopy, lockedCopy } from '../duplicates-fixtures.ts'

const detail = (shown: ReturnType<typeof group>, kept: readonly number[] = [0]) => mount(DuplicateGroupDetail, { props: { group: shown, kept, previewUrl: () => '', dismiss: vi.fn(async () => {}), removable: true } })
const row = (shown: ReturnType<typeof group>, batchable: boolean) => mount(DuplicateGroupRow, { props: { group: shown, imageUrl: () => '', selectable: true, batchable } })

describe('a copy that stays in the group detail', () => {
	// spec: DUPLICATES-006.27
	it.each([
		['notPermitted', 'Kept: you may not delete it'],
		['noTrashBin', 'Kept: the trash bin would not keep it'],
		['tooLarge', 'Kept: too large for the trash bin'],
	] as const)('says why for %s where the verdict stands, also in the row name', (reason, words) => {
		const rows = detail(group('g', { copies: [copy(1, file('a.jpg')), keptCopy(2, reason, file('b.jpg'))] })).findAll('[data-duplicate-copy]')

		expect(rows[1]!.find('.duplicate-copy__verdict').text()).toBe(words)
		expect(rows[1]!.attributes('aria-label')).toContain(words)
		expect(rows[1]!.text()).not.toContain('Remove this copy')
	})

	// spec: DUPLICATES-006.27
	it('counts only the copy that may go, and offers no removal when none may', () => {
		const three = group('g', { copies: [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg')), copy(3, file('c.jpg'))] })

		expect(detail(three).find('[data-duplicate-remove]').text()).toBe('Move 1 copy to trash…')
		expect(detail({ ...three, copies: three.copies.slice(0, 2) }).find('[data-duplicate-remove]').exists()).toBe(false)
	})

	// spec: DUPLICATES-006.27
	it('may still be chosen as the copy to keep', async () => {
		const wrapper = detail(group('g', { copies: [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg'))] }))

		await wrapper.findAll('[data-duplicate-copy]')[1]!.findAll('button').find((button) => button.text() === 'Keep this one instead')!.trigger('click')

		expect(wrapper.emitted('keepInstead')).toEqual([[1]])
	})

	// spec: DUPLICATES-006.27
	it('is not offered for removal while it is kept beside another copy', () => {
		const rows = detail(group('g', { copies: [keptCopy(1, 'notPermitted', file('a.jpg')), copy(2, file('b.jpg'))] }), [0, 1]).findAll('[data-duplicate-copy]')

		expect(rows.map((each) => each.text().includes('Remove this copy'))).toEqual([false, true])
	})
})

describe('a group in which nothing is kept yet', () => {
	// spec: DUPLICATES-006.27
	it('offers the same single choice on a copy that stays or is locked as on the others', () => {
		const copies = [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg')), lockedCopy(3, 'Diashow Rom', file('c.jpg'))]
		const rows = detail(group('g', { status: 'decide', reason: 'no-rule', keeper: null, rule: null, savedBytes: null, copies }), []).findAll('[data-duplicate-copy]')

		expect(rows.map((each) => each.findAll('button').map((button) => button.text()).filter((text) => text.startsWith('Keep')))).toEqual([['Keep this one'], ['Keep this one'], ['Keep this one']])
	})
})

describe('a digiKam version in the group detail', () => {
	// spec: DUPLICATES-002.21, DUPLICATES-002.22
	it.each([
		['version', 'Version, kept'],
		['unreadable', 'Kept: its edit history could not be read'],
	] as const)('reads for %s what it is and offers no choice, while another copy goes', (reason, words) => {
		const wrapper = detail(group('g', { copies: [copy(1, file('a.jpg')), keptCopy(2, reason, file('b.jpg')), copy(3, file('c.jpg'))] }))
		const rows = wrapper.findAll('[data-duplicate-copy]')

		expect(rows[1]!.find('.duplicate-copy__verdict').text()).toBe(words)
		expect(rows[1]!.findAll('button').filter((button) => /^(Keep|Remove) this/.test(button.text()))).toEqual([])
		expect(rows[2]!.text()).toContain('Keep this one instead')
		expect(wrapper.find('[data-duplicate-remove]').text()).toBe('Move 1 copy to trash…')
	})

	// spec: DUPLICATES-002.23
	it('is no choice either while the group needs a decision', () => {
		const rows = detail(group('g', { status: 'decide', reason: 'version', keeper: null, rule: null, savedBytes: null, copies: [keptCopy(1, 'version', file('a.jpg')), copy(2, file('b.jpg')), copy(3, file('c.jpg'))] }), []).findAll('[data-duplicate-copy]')

		expect(rows.map((each) => each.text().includes('Keep this one'))).toEqual([false, true, true])
		expect(rows[0]!.find('.duplicate-copy__verdict').text()).toBe('Version, kept')
	})
})

describe('the tick of a group no copy of which may go', () => {
	const tipOf = (wrapper: ReturnType<typeof row>) => wrapper.find('[data-duplicate-select]').attributes('data-tip-reason')

	// spec: DUPLICATES-006.27, DUPLICATES-007.1
	it('is off and says no copy is marked Remove, not that a decision is missing', () => {
		const stays = row(group('g', { savedBytes: 0, copies: [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg'))] }), false)

		expect(stays.find('[data-duplicate-select]').attributes('aria-disabled')).toBe('true')
		expect(tipOf(stays)).toBe('No copy is marked Remove')
		expect(stays.text()).not.toContain('saves')
		expect(tipOf(row(group('g', { status: 'decide', keeper: null, savedBytes: null }), false))).toBe('This group needs your decision first')
	})
})
