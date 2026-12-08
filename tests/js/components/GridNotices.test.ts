// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import GridNotices from '../../../src/components/GridNotices.vue'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../../src/logic/pairing.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'

const pictures = (paths: readonly string[]) => pairPictures(paths.map((path, index) => ({ path, fileId: index + 1 })), DEFAULT_PAIRING_SETTINGS)
const notices = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[role="note"], [role="alert"]').map((notice) => notice.text())

describe('GridNotices', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: LISTING-002.11
	it('folds every ambiguous base name of a folder into one notice that lists each', () => {
		const wrapper = mount(GridNotices, { props: { pictures: pictures(['/P/A.JPG', '/P/a.jpg', '/P/A.NEF', '/P/B.JPG', '/P/x&y.JPG', '/P/x&y.JPEG']) } })

		// The test catalogue marks a plural form twice, once as a form and once as the chosen text.
		expect(wrapper.findAll('[data-ambiguous-notice]')).toHaveLength(1)
		expect(wrapper.find('summary').text()).toBe(`${TRANSLATED_MARK}${TRANSLATED_MARK}2 names are shared by several files; shown as singles`)
		expect(wrapper.findAll('li').map((item) => item.text())).toEqual([
			`${TRANSLATED_MARK}${TRANSLATED_MARK}3 files share the name A; shown as singles`,
			`${TRANSLATED_MARK}${TRANSLATED_MARK}2 files share the name x&y; shown as singles`,
		])
	})

	// spec: LISTING-002.11
	it('keeps one banner and every name findable across many folders with duplicate names', () => {
		const paths = Array.from({ length: 170 }, (_, i) => [`/Y${i}/IMG.JPG`, `/Y${i}/img.jpg`]).flat()
		const wrapper = mount(GridNotices, { props: { pictures: pictures(paths) } })

		expect(wrapper.findAll('[data-ambiguous-notice]')).toHaveLength(1)
		expect(notices(wrapper)).toHaveLength(1)
		expect(wrapper.findAll('li')).toHaveLength(170)
	})

	// spec: BROWSE-005.1
	it('tells a subtree listed by section how many photos it holds, and nothing without one', () => {
		const wrapper = mount(GridNotices, { props: { pictures: [], subtreePhotos: 48_000 } })
		const without = mount(GridNotices, { props: { pictures: [], subtreePhotos: null } })

		expect(wrapper.find('[data-subtree-notice]').text()).toBe(`${TRANSLATED_MARK}${TRANSLATED_MARK}48,000 photos in this subtree: each folder lists when you scroll to it.`)
		expect(without.find('[data-subtree-notice]').exists()).toBe(false)
	})

	// spec: GRID-001.11
	it('says how many of how many photos the cap shows, only when the cap cut the cull', () => {
		const cut = mount(GridNotices, { props: { pictures: pictures(['/P/A.JPG']), capped: { shown: 20_000, total: 20_312 } } })
		const whole = mount(GridNotices, { props: { pictures: pictures(['/P/A.JPG']), capped: null } })

		expect(notices(cut)).toEqual([`${TRANSLATED_MARK}Showing the first 20,000 of 20,312 photos by capture time – pick fewer folders to see the rest`])
		expect(notices(whole)).toEqual([])
	})

	it('shows nothing while every base name is unique', () => {
		const wrapper = mount(GridNotices, { props: { pictures: pictures(['/P/A.JPG', '/P/A.NEF']) } })

		expect(notices(wrapper)).toEqual([])
	})

	// spec: SERIES-003.33
	it('says the grid does not compare photos while a similarity run does', () => {
		const shown = mount(GridNotices, { props: { pictures: [], hashesPaused: true } })
		const hidden = mount(GridNotices, { props: { pictures: [], hashesPaused: false } })

		expect(shown.find('[data-hashes-paused-notice]').text()).toBe(`${TRANSLATED_MARK}While the Similarity run is going, the grid does not compare photos itself.`)
		expect(hidden.find('[data-hashes-paused-notice]').exists()).toBe(false)
	})
})
