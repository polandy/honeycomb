// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EndFacts } from '../../../src/logic/end-summary.ts'
import type { LoupeEndSummary, LoupeFolderEnd } from '../../../src/loupe/photo-loupe-props.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeEndCard from '../../../src/components/LoupeEndCard.vue'
import { nameOf } from './accessible-name.ts'
import { DONE_OFFER, OPEN_OFFER } from './end-done-offers.ts'

enableAutoUnmount(afterEach)

const GB = 1024 ** 3
const FACTS: EndFacts = { raw: { stay: 41, total: 50 }, bytes: { now: 1.5 * GB, after: GB }, deleting: null, kinds: { pairs: 50, rawOnly: 0, renderedOnly: 70 }, taken: null }
const ALL_CLEAR: LoupeEndSummary = { facts: FACTS, attention: [] }
const DOLOMITES: LoupeFolderEnd = { folder: '2026-10-12 Dolomites', path: '/Photos/2026/Travel/2026-10-12 Dolomites', previous: null, next: '2026-10-13 Seiser Alm', decided: 42, total: 120, summary: ALL_CLEAR }

/** What the card knows while the folder tree is read. */
const READING: Partial<LoupeFolderEnd> = { next: null, unread: 'reading', count: 'settling' }

/** The end card of the Dolomites folder, mounted in the document so it can take the focus. */
function mountCard(end: Partial<LoupeFolderEnd>) {
	return mount(LoupeEndCard, { props: { end: { ...DOLOMITES, ...end }, count: 120 }, attachTo: document.body })
}

type Card = ReturnType<typeof mountCard>

/** Each button's accessible name: its label, else its text. */
const names = (wrapper: Card) => wrapper.find('.end-card-actions').findAll('button').map((button) => nameOf(button.element))
/** The button named `name`. */
const button = (wrapper: Card, name: string) => wrapper.findAll('button').find((each) => nameOf(each.element) === name)!
const primary = (wrapper: Card) => wrapper.find('.end-card-actions__primary')
const attention = (wrapper: Card) => wrapper.find('.end-card-summary__attention')

describe('LoupeEndCard', () => {
	// spec: BROWSE-003.24, BROWSE-003.9
	it('offers Mark done and open next across the card, then Mark done, Back to the last photo, Previous and Next folder, each asking for its own', async () => {
		const wrapper = mountCard({ offer: OPEN_OFFER, previous: '2026-10-11 Lake' })

		expect(names(wrapper)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Previous folder 2026-10-11 Lake', 'Next folder 2026-10-13 Seiser Alm'])
		expect(primary(wrapper).text()).toContain('Mark done and open next ›')
		for (const name of ['Mark done', 'Back to the last photo', 'Previous folder 2026-10-11 Lake', 'Next folder 2026-10-13 Seiser Alm']) {
			await button(wrapper, name).trigger('click')
		}
		await primary(wrapper).trigger('click')
		expect(['markDone', 'back', 'previous', 'next', 'markDoneNext'].map((name) => wrapper.emitted(name)?.length)).toEqual([1, 1, 1, 1, 1])
		expect(wrapper.emitted('grid')).toBeUndefined()
	})

	// spec: BROWSE-003.24
	it('takes the focus on the card itself, not on a button, and keeps Space from the page', () => {
		const wrapper = mountCard({ offer: OPEN_OFFER })
		const card = wrapper.find('.loupe-end-card')

		expect(document.activeElement).toBe(card.element)
		expect(card.attributes('role')).toBe('dialog')
		const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
		card.element.dispatchEvent(space)
		expect(space.defaultPrevented).toBe(true)
		expect(wrapper.emitted()).not.toHaveProperty('markDoneNext')
	})

	// spec: BROWSE-003.24
	it('keeps the folder slots where a neighbour is missing, so the primary stays in its place', () => {
		const wrapper = mountCard({ offer: OPEN_OFFER })

		expect(wrapper.findAll('.end-card-actions > *')).toHaveLength(5)
		expect(wrapper.findAll('.end-card-actions__slot')).toHaveLength(1)
	})

	// spec: BROWSE-003.1
	it('offers Open next folder as the primary and Back to the grid where Mark done is not offered, the decided count in Browse', async () => {
		const wrapper = mountCard({})

		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.find('.loupe-end-card__path').text()).toBe('Photos/2026/Travel')
		expect(wrapper.find('.end-card-summary__line').text()).toBe('42 of 120 decided.')
		expect(names(wrapper)).toEqual(['Open next folder ›', 'Back to the grid', 'Back to the last photo', 'Next folder 2026-10-13 Seiser Alm'])
		await primary(wrapper).trigger('click')
		await button(wrapper, 'Back to the grid').trigger('click')
		expect([wrapper.emitted('next')?.length, wrapper.emitted('grid')?.length]).toEqual([1, 1])
	})

	// spec: BROWSE-003.9
	it('offers Mark done and open next for a folder whose photos are all decided but not yet marked done', () => {
		const wrapper = mountCard({ offer: { state: 'complete', doneLine: null } })

		expect(names(wrapper)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Next folder 2026-10-13 Seiser Alm'])
	})

	// spec: BROWSE-003.10
	it('shows the pressed Mark done busy while the write runs', async () => {
		const wrapper = mountCard({ offer: OPEN_OFFER })
		await button(wrapper, 'Mark done').trigger('click')
		await wrapper.setProps({ end: { ...DOLOMITES, offer: OPEN_OFFER, busy: true } })

		expect(wrapper.find('button[aria-busy="true"]').text()).toBe('Marking…')
		expect(primary(wrapper).attributes('aria-busy')).toBeUndefined()
	})

	// spec: BROWSE-003.11
	it('shows a done folder\'s done line, Open next folder as the primary and Reopen in place of Mark done', async () => {
		const wrapper = mountCard({ offer: DONE_OFFER })

		expect(wrapper.find('.loupe-end-card__done').text()).toBe('✓ Done 2026-11-02 · by Andy')
		expect(names(wrapper)).toEqual(['Open next folder ›', 'Reopen', 'Back to the last photo', 'Next folder 2026-10-13 Seiser Alm'])
		await button(wrapper, 'Reopen').trigger('click')
		expect(wrapper.emitted('reopen')).toHaveLength(1)
	})

	// spec: BROWSE-003.12, BROWSE-003.6
	it('offers Mark done as the primary and Back to the grid at the end of the library, the folder named under the title', () => {
		const wrapper = mountCard({ next: null, previous: '2026-10-11 Lake', offer: OPEN_OFFER })

		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of the library.')
		expect(wrapper.findAll('.loupe-end-card__path').map((line) => line.text())).toEqual(['Photos/2026/Travel', '2026-10-12 Dolomites'])
		expect(names(wrapper)).toEqual(['Mark done', 'Back to the grid', 'Back to the last photo', 'Previous folder 2026-10-11 Lake'])
	})

	// spec: BROWSE-003.27
	it('names the folder and says no open folder is left when only done folders follow, not the end of the library', () => {
		const wrapper = mountCard({ next: null, restDone: true, offer: OPEN_OFFER })

		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.text()).toContain('No open folder is left.')
	})

	// spec: BROWSE-003.6
	it('makes Back to the grid the primary at the end of the library without Mark done, its slot kept', async () => {
		const wrapper = mountCard({ next: null })

		expect(names(wrapper)).toEqual(['Back to the grid', 'Back to the last photo'])
		expect(wrapper.findAll('.end-card-actions__slot')).toHaveLength(3)
		await primary(wrapper).trigger('click')
		expect(wrapper.emitted('grid')).toHaveLength(1)
	})

	// spec: BROWSE-003.29
	it('holds the room of what the folder tree still has to say with placeholders, Back to the last photo the only action', () => {
		const wrapper = mountCard(READING)

		expect(names(wrapper)).toEqual(['Back to the last photo'])
		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.find('.loupe-end-card').attributes('aria-busy')).toBe('true')
		expect(wrapper.findAll('[data-end-placeholder]')).toHaveLength(5)
		expect(wrapper.find('.end-card-summary [data-count-placeholder]').exists()).toBe(true)
		expect(wrapper.text()).not.toContain('End of the library')
		expect(wrapper.text()).not.toContain('decided.')
	})

	// spec: BROWSE-003.29
	it.each([
		['a next folder', {}, ''],
		['the end of the library', { next: null }, 'End of the library.'],
		['only done folders after it', { next: null, restDone: true }, 'No open folder is left.'],
		['a done folder at the end of the library', { next: null, offer: DONE_OFFER }, '✓ Done 2026-11-02 · by Andy End of the library.'],
	])('fills in %s, keeping its title and the one line under it', async (_name, end, line) => {
		const wrapper = mountCard(READING)
		await wrapper.setProps({ end: { ...DOLOMITES, ...end } })

		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.findAll('.loupe-end-card__head > *')).toHaveLength(3)
		expect(wrapper.findAll('.loupe-end-card__slot > *').map((part) => part.text()).join(' ')).toBe(line)
		expect(wrapper.findAll('[data-end-placeholder], [data-count-placeholder]')).toHaveLength(0)
		expect(wrapper.find('.loupe-end-card').attributes('aria-busy')).toBeUndefined()
	})

	// spec: BROWSE-003.30
	it.each([['while it was open', READING], ['before it opened', { ...READING, unread: 'failed' as const }]])('says that the folders could not be read when the read failed %s, without a next folder or a placeholder', async (_name, start) => {
		const wrapper = mountCard(start)
		await wrapper.setProps({ end: { ...DOLOMITES, next: null, unread: 'failed', count: 'unknown' } })

		expect(names(wrapper)).toEqual(['Back to the grid', 'Back to the last photo'])
		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(wrapper.text()).toContain('The folders could not be read.')
		expect(wrapper.text()).not.toContain('End of the library')
		expect(wrapper.find('.end-card-summary__line').text()).toBe('120 photos')
		expect(wrapper.findAll('[data-end-placeholder], [data-count-placeholder]')).toHaveLength(0)
	})

	// spec: BROWSE-003.18
	it('shows the bar of rejected, unflagged and picked with the reject rate in Cull in place of the decided count', () => {
		const wrapper = mountCard({ offer: OPEN_OFFER, flags: { rejected: 40, unflagged: 78, picked: 2 } })

		expect(wrapper.text()).not.toContain('decided')
		expect(wrapper.findAll('.flag-split__word').map((word) => word.text())).toEqual(['40 rejected', '78 unflagged', '2 picked'])
		expect(wrapper.find('.flag-split__stay').text()).toBe('80 of 120 photos stay · reject rate 33%')
	})

	// spec: BROWSE-003.19
	it('ends a folder set of several folders with their number, the three counts, Back to the last photo and Back to the grid', async () => {
		const set: LoupeFolderEnd = { folder: '', previous: null, next: null, decided: 0, total: 10, folders: 3, flags: { rejected: 4, unflagged: 5, picked: 1 }, summary: ALL_CLEAR }
		const wrapper = mount(LoupeEndCard, { props: { end: set, count: 10 }, attachTo: document.body })

		expect(wrapper.find('.loupe-end-card__title').text()).toBe('End of 3 folders.')
		expect(wrapper.find('.loupe-end-card__path').text()).toBe('Folder set')
		expect(names(wrapper)).toEqual(['Back to the last photo', 'Back to the grid'])
		await button(wrapper, 'Back to the grid').trigger('click')
		expect(wrapper.emitted('grid')).toHaveLength(1)
	})

	// spec: BROWSE-003.21
	it('shows the RAW that stay and the size now and after on one facts line', () => {
		const wrapper = mountCard({})

		expect(wrapper.find('.end-card-summary__raw').text()).toBe('41 RAW stay of 50')
		expect(wrapper.find('.end-card-summary__size').text()).toBe('1.5 GB → 1 GB')
	})

	// spec: BROWSE-003.21
	it('reads No RAW files in the same slot for a folder without RAW, and the delete\'s progress while it runs', () => {
		const wrapper = mountCard({ summary: { facts: { ...FACTS, raw: { stay: 0, total: 0 }, deleting: { done: 64, total: 180 } }, attention: [] } })

		expect(wrapper.find('.end-card-summary__raw').text()).toBe('No RAW files')
		expect(wrapper.find('.end-card-summary__raw').classes()).toContain('end-card-summary__raw--none')
		expect(wrapper.find('.end-card-summary__size').text()).toBe('deleting 64 of 180…')
	})

	// spec: BROWSE-003.22
	it('reads all shown and saved with nothing open, as a polite live region', () => {
		const wrapper = mountCard({})

		expect(attention(wrapper).text()).toBe('✓All 120 photos shown · all saved')
		expect(wrapper.find('[role="status"][aria-live="polite"]').text()).toBe('All 120 photos shown · all saved')
	})

	// spec: BROWSE-003.22
	it('keeps announcing the attention line from outside the tabs, Details showing too', async () => {
		const wrapper = mountCard({ summary: { facts: FACTS, attention: [{ kind: 'notShown', count: 3, first: 7 }] } })
		const live = wrapper.find('[role="status"][aria-live="polite"]').element
		await button(wrapper, 'Details').trigger('click')

		expect(wrapper.find('[role="status"][aria-live="polite"]').element).toBe(live)
		expect(live.textContent!.trim()).toBe('3 photos not shown yet')
	})

	// spec: BROWSE-003.20
	it('moves between the tabs by the arrow keys, only the selected tab in the Tab order', async () => {
		const wrapper = mountCard({})
		const tabs = () => wrapper.findAll('[role="tab"]')
		expect(tabs().map((tab) => tab.attributes('tabindex'))).toEqual(['0', '-1'])

		await tabs()[0]!.trigger('keydown', { key: 'ArrowRight' })
		expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('Details')
		expect(document.activeElement).toBe(tabs()[1]!.element)
		expect(tabs().map((tab) => tab.attributes('tabindex'))).toEqual(['-1', '0'])

		await tabs()[1]!.trigger('keydown', { key: 'ArrowLeft' })
		expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('Summary')
		await tabs()[0]!.trigger('keydown', { key: 'ArrowLeft' })
		expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('Details')
	})

	// spec: BROWSE-003.22, BROWSE-003.23
	it('shows the most urgent point in red, +1 opening Details with every warning', async () => {
		const wrapper = mountCard({ summary: { facts: FACTS, attention: [{ kind: 'notSaved' }, { kind: 'notShown', count: 3, first: 7 }] } })

		expect(attention(wrapper).classes()).toContain('end-card-summary__attention--error')
		expect(wrapper.find('.end-card-summary__point').text()).toBe('Last change not saved')
		expect(button(wrapper, 'Show')).toBeUndefined()
		await button(wrapper, '1 more in Details').trigger('click')

		expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('Details')
		expect(wrapper.findAll('dd.end-card-summary__error').map((line) => line.text())).toEqual(['Last change not saved'])
		expect(wrapper.findAll('dd.end-card-summary__warning').map((line) => line.text())).toEqual(['3 photos not shown yet'])
	})

	// spec: BROWSE-003.23
	it('offers Show for the photos not shown yet, asking for the first of them', async () => {
		const wrapper = mountCard({ summary: { facts: FACTS, attention: [{ kind: 'notShown', count: 3, first: 7 }] } })

		expect(attention(wrapper).classes()).toContain('end-card-summary__attention--warning')
		expect(wrapper.find('.end-card-summary__point').text()).toBe('3 photos not shown yet')
		await button(wrapper, 'Show').trigger('click')
		expect(wrapper.emitted('show')).toEqual([[7]])
	})

	// spec: BROWSE-003.22
	it('reads the open saves with their count', () => {
		const wrapper = mountCard({ summary: { facts: FACTS, attention: [{ kind: 'saving', count: 1 }] } })

		expect(wrapper.find('.end-card-summary__point').text()).toBe('Saving 1 change…')
	})

	// spec: BROWSE-003.26
	it('lists the file kinds and the capture range in Details, without the size, and goes back to the summary', async () => {
		const taken = { from: Date.UTC(2026, 9, 12, 7) / 1000, to: Date.UTC(2026, 9, 12, 18) / 1000 }
		const wrapper = mountCard({ total: 120, summary: { facts: { ...FACTS, kinds: { pairs: 50, rawOnly: 1, renderedOnly: 69 }, taken }, attention: [] } })
		await button(wrapper, 'Details').trigger('click')

		const rows = wrapper.findAll('.end-card-summary__details dd').map((row) => row.text())
		expect(rows[0]).toBe('120 · 50 RAW+JPEG · 1 RAW only · 69 JPEG only')
		expect(rows[1]).toMatch(/2026/)
		expect(rows[1]).not.toContain('–')
		expect(wrapper.text()).not.toContain('GB')
		await button(wrapper, 'Summary').trigger('click')
		expect(wrapper.find('.end-card-summary__raw').exists()).toBe(true)
	})

	// spec: BROWSE-003.25
	it('names a neighbour by the words it does not share with the open folder, the full name as tooltip and accessible name', () => {
		const wrapper = mountCard({ folder: 'Wedding 2026 – Ceremony', previous: 'Wedding 2026 – Getting ready', next: 'Wedding 2026 – Reception' })

		expect(wrapper.findAll('.end-card-actions__name').map((name) => name.text())).toEqual(['… Getting ready', '… Reception'])
		const next = button(wrapper, 'Next folder Wedding 2026 – Reception')
		expect(next.attributes('data-tip')).toBe('Wedding 2026 – Reception')
	})

	// spec: SEARCH-003.16
	it('ends the results with Back to the results', async () => {
		const wrapper = mount(LoupeEndCard, { props: { results: { query: 'dolo', running: false }, count: 52 }, attachTo: document.body })

		expect(wrapper.find('.loupe-end-card__text').text()).toBe('End of the results. 52 photos for “dolo”.')
		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('grid')).toHaveLength(1)
	})

	// spec: DECISIONS-002.26
	it.each([
		['settling', ''],
		['unknown', '120 photos'],
	] as const)('names no decided number on the end card while the count is %s', (count, text) => {
		const wrapper = mountCard({ count })

		expect(wrapper.find('.end-card-summary__line').text()).toBe(text)
	})
})
