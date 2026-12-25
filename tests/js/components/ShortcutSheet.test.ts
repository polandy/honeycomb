// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShortcutSheet from '../../../src/components/ShortcutSheet.vue'
import { withoutEditKeys } from '../../../src/edit/edit-context.ts'
import { KEYMAP } from '../../../src/logic/hotkeys.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'
import { DialogStub } from './stubs.ts'

/** The sheet on a keyboard with Ctrl, or with ⌘ when `mac`. */
function mountSheet(props: Record<string, unknown> = {}, mac = false) {
	vi.spyOn(navigator, 'platform', 'get').mockReturnValue(mac ? 'MacIntel' : 'Linux x86_64')
	return mount(ShortcutSheet, { props, global: { stubs: { NcDialog: DialogStub } } })
}

const rows = (wrapper: ReturnType<typeof mountSheet>) => wrapper.findAll('tr:has(td)').map((row) => [row.findAll('kbd').map((cap) => cap.text()), row.find('td:last-child').text()])

describe('ShortcutSheet', () => {
	afterEach(() => vi.restoreAllMocks())

	// spec: KEYS-001.1
	it('lists every key of the key map under its group, its caps as keys', () => {
		const wrapper = mountSheet()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Keyboard shortcuts')
		expect(wrapper.findAll('th[scope="rowgroup"]').map((heading) => heading.text())).toEqual(['Flags', 'Rating, colour label, Keep RAW', 'Views and photos', 'Edit', 'Filter and selection', 'Undo, delete and help', 'Vi keys (Settings › Keyboard)'])
		expect(rows(wrapper)).toHaveLength(KEYMAP.length)
		expect(rows(wrapper)[0]).toEqual([['P'], 'Pick (again: unflag)'])
		expect(rows(wrapper).every(([, label]) => label !== '')).toBe(true)
	})

	// spec: KEYS-001.20
	it('lists Space and Shift+Space as the next and previous photo and Z as fit and 100 %', () => {
		expect(rows(mountSheet())).toEqual(expect.arrayContaining([[['Space', 'Shift+Space'], 'Loupe: next photo, previous photo'], [['Z'], 'Loupe: fit / 100 %']]))
	})

	// spec: IMMICH-002.17
	it('leaves out the keys it is told the source does not offer', () => {
		const wrapper = mountSheet({ hidden: new Set(['tag', 'move']) })

		expect(rows(wrapper)).toHaveLength(KEYMAP.length - 2)
		expect(rows(wrapper).some(([caps]) => caps?.[0] === 'T' || caps?.[0] === 'M')).toBe(false)
	})

	// spec: EDIT-004.2, IMMICH-002.17
	it('leaves out a group none of whose keys the source offers', () => {
		const wrapper = mountSheet({ hidden: withoutEditKeys(new Set()) })

		expect(wrapper.findAll('th[scope="rowgroup"]').map((heading) => heading.text())).not.toContain('Edit')
		expect(wrapper.findAll('tbody')).toHaveLength(6)
		expect(rows(wrapper).some(([caps]) => caps?.[0] === 'Shift+E')).toBe(false)
	})

	// spec: SERIES-001.23
	it('names Enter for the loupe and for full screen from the series compare', () => {
		expect(rows(mountSheet()).find(([caps]) => caps?.[0] === 'Enter')).toEqual([['Enter'], 'Open the loupe; series compare: view full screen'])
	})

	// spec: LOUPE-001.25
	it('names N for the series compare and, in the loupe, for the shown photo\'s series', () => {
		expect(rows(mountSheet()).find(([caps]) => caps?.[0] === 'N')).toEqual([['N'], 'Compare series; loupe: the shown photo\'s series'])
	})

	// spec: LOUPE-002.15
	it('names Shift+P for the series compare, the series viewer and the loupe alike', () => {
		expect(rows(mountSheet()).find(([caps]) => caps?.[0] === 'Shift+P')).toEqual([['Shift+P'], 'Series: pick this, reject the rest'])
	})

	// spec: KEYS-001.17
	it('names Alt+↑ and Alt+↓ as previous and next folder under Views and photos', () => {
		const views = mountSheet().findAll('tbody').find((body) => body.find('th').text() === 'Views and photos')!
		const named = views.findAll('tr:has(td)').map((row) => [row.findAll('kbd').map((cap) => cap.text()), row.find('td:last-child').text()])
		expect(named).toContainEqual([['Alt+↑'], 'Previous folder'])
		expect(named).toContainEqual([['Alt+↓'], 'Next folder'])
	})

	// spec: KEYS-001.14, KEYS-001.15
	it('names / as Search under Filter and selection, with no vi row for it', () => {
		const sheet = mountSheet()
		const filter = sheet.findAll('tbody').find((body) => body.find('th').text() === 'Filter and selection')!
		const named = filter.findAll('tr:has(td)').map((row) => [row.findAll('kbd').map((cap) => cap.text()), row.find('td:last-child').text()])
		expect(named).toContainEqual([['/'], 'Search'])
		expect(rows(sheet).filter(([caps]) => (caps as string[]).includes('/'))).toEqual([[['/'], 'Search']])
	})

	// spec: BROWSE-003.14
	it('names Alt+Shift+↓ as marking the folder done and opening the next under Views and photos', () => {
		const views = mountSheet().findAll('tbody').find((body) => body.find('th').text() === 'Views and photos')!
		const named = views.findAll('tr:has(td)').map((row) => [row.findAll('kbd').map((cap) => cap.text()), row.find('td:last-child').text()])
		expect(named).toContainEqual([['Alt+Shift+↓'], 'Mark the folder done and open the next'])
	})

	// spec: KEYS-001.4
	it('names Shift with X, U or a digit and Caps Lock as decide and advance, apart from Shift+P', () => {
		const named = rows(mountSheet())
		expect(named.find(([caps]) => caps?.[0] === 'Shift+X')).toEqual([['Shift+X', 'Shift+U'], 'Reject or unflag and go to the next photo'])
		expect(named.find(([caps]) => caps?.[0] === 'Shift+0')).toEqual([['Shift+0', 'Shift+5'], 'Set rating and go to the next photo'])
		expect(named.find(([caps]) => caps?.[0] === 'Caps Lock')).toEqual([['Caps Lock'], 'On: every flag, rating or label key also goes to the next photo'])
	})

	// spec: GRID-004.3
	it('names Shift+J for the file names in the grid', () => {
		expect(rows(mountSheet()).find(([caps]) => caps?.[0] === 'Shift+J')).toEqual([['Shift+J'], 'Grid: show or hide the file names'])
	})

	// spec: EDIT-009.1, KEYS-001.1
	it('names Shift+I for the info overlay, apart from I for the info panel', () => {
		const named = rows(mountSheet())
		expect(named.find(([caps]) => caps?.[0] === 'Shift+I')).toEqual([['Shift+I'], 'Loupe and Edit: show the histogram, the details or neither over the photo'])
		expect(named.find(([caps]) => caps?.[0] === 'I')).toEqual([['I'], 'Show or hide the info panel'])
	})

	// spec: KEYS-001.12
	it('lays out every group in one table, so all groups share the key column', () => {
		const wrapper = mountSheet()
		expect(wrapper.findAll('table')).toHaveLength(1)
		expect(wrapper.findAll('tbody')).toHaveLength(7)
		expect(wrapper.findAll('th[scope="rowgroup"]').every((heading) => heading.attributes('colspan') === '2')).toBe(true)
	})

	// spec: KEYS-001.12
	it('shows a range as from – to and Ctrl as ⌘ on a Mac', () => {
		const wrapper = mountSheet({}, true)
		const rating = wrapper.findAll('tr').find((row) => row.text().includes('Set rating'))!
		expect(rating.find('td').text()).toBe('0 – 5')
		expect(rows(wrapper).find(([, label]) => label === 'Undo')![0]).toEqual(['⌘+Z'])
	})

	// spec: KEYS-001.12
	it('closes by its Close button and by the dialog\'s own close', async () => {
		const wrapper = mountSheet()
		await wrapper.find('button').trigger('click')
		wrapper.findComponent(DialogStub).vm.$emit('closing')
		expect(wrapper.emitted('close')).toHaveLength(2)
	})

	it('opens inside the given container', () => {
		expect(mountSheet({ container: '.photo-loupe' }).find('[role="dialog"]').attributes('data-container')).toBe('.photo-loupe')
	})

	describe('with the marked catalogue', () => {
		beforeEach(installMarkedCatalogue)
		afterEach(uninstallMarkedCatalogue)

		it('translates every text but the key caps', () => {
			const wrapper = mountSheet()
			expect(wrapper.find('th').text()).toBe(`${TRANSLATED_MARK}Flags`)
			wrapper.findAll('kbd').forEach((cap) => cap.element.remove())
			expect(untranslatedText(wrapper.element)).toEqual([])
		})
	})
})
