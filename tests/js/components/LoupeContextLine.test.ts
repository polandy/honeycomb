// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ContextSegment } from '../../../src/logic/context-line.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeContextLine from '../../../src/components/LoupeContextLine.vue'
import { folderSegments } from '../../../src/logic/context-line.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.unstubAllGlobals()
})

const LONG = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
const PATH = folderSegments(`/Photos/2026/${LONG}`)

/** The line at a phone's width when `phone`, else wide. */
function mountLine(segments: readonly ContextSegment[], state: 'open' | 'done' | null, phone = false) {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeContextLine, { props: { segments, state } })
}
const shown = (wrapper: ReturnType<typeof mountLine>) => wrapper.findAll('.loupe-context__segment').map((segment) => segment.text())

describe('LoupeContextLine', () => {
	// spec: LOUPE-001.41
	it('shows every segment and the folder state on a wide screen, the last cut in the middle', () => {
		const wrapper = mountLine(PATH, 'open')

		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('.loupe-context__segment--last .loupe-context__tail').text()).toBe('fugio-Lavaredo')
		expect(wrapper.findAll('.loupe-context__separator')).toHaveLength(2)
		expect(wrapper.find('.loupe-context__state').text()).toBe('Open')
		expect(wrapper.find('.loupe-context__more').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('reads Done for a done folder and shows no state where the source has none', () => {
		expect(mountLine(PATH, 'done').find('.loupe-context__state').text()).toBe('✓ Done')
		expect(mountLine(PATH, null).find('.loupe-context__state').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('folds the earlier segments and the state into the "…" sheet on a phone', async () => {
		const wrapper = mountLine(PATH, 'done', true)

		expect(shown(wrapper)).toEqual([LONG])
		expect(wrapper.find('.loupe-context__state').exists()).toBe(false)
		const more = wrapper.find('.loupe-context__more')
		expect(more.attributes('aria-expanded')).toBe('false')
		await more.trigger('click')
		expect(more.attributes('aria-expanded')).toBe('true')
		expect(wrapper.findAll('.loupe-context__level').map((level) => level.text())).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('.loupe-context__sheet-state').text()).toBe('Folder ✓ Done')
		await wrapper.findAll('.loupe-context__level')[1]!.trigger('click')
		expect(wrapper.emitted('open')).toEqual([[{ kind: 'folder', path: '/Photos/2026' }]])
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('offers no "…" on a phone for one segment without a state', () => {
		expect(mountLine([{ label: 'Immich', to: { kind: 'grid' } }], null, true).find('.loupe-context__more').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('leads a tapped segment to its level, and a segment without a level is no button', async () => {
		const wrapper = mountLine([{ label: 'Immich', to: { kind: 'library' } }, { label: 'Albums', to: null }, { label: 'Tegernsee', to: { kind: 'grid' } }], null)

		const segments = wrapper.findAll('.loupe-context__segment')
		expect(segments.map((segment) => segment.element.tagName)).toEqual(['BUTTON', 'SPAN', 'BUTTON'])
		await segments[0]!.trigger('click')
		await segments[1]!.trigger('click')
		await segments[2]!.trigger('click')
		expect(wrapper.emitted('open')).toEqual([[{ kind: 'library' }], [{ kind: 'grid' }]])
	})

	// spec: LOUPE-001.41
	it('closes the sheet when the photo\'s path changes', async () => {
		const wrapper = mountLine(PATH, null, true)

		await wrapper.find('.loupe-context__more').trigger('click')
		await wrapper.setProps({ segments: folderSegments('/Photos/2025/Lake') })
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
		expect(shown(wrapper)).toEqual(['Lake'])
	})
})
