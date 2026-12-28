// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ViewStatePatch } from '../../../src/logic/view-state.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { logger } from '../../../src/shared/logger.ts'
import { useWhatsNew } from '../../../src/whatsnew/whats-new-flow.ts'

afterEach(() => {
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

const section = (version: string, ...titles: string[]) => `## ${version}\n### en\n${titles.map((title) => `- **${title}.** How it works. \`Edit > Crop\``).join('\n')}`
const SOURCE = `# What's new\nlanguages: en\nsince: 0.22.0\n\n${[section('0.24.0', 'Later'), section('0.23.0', 'Crop', 'Export'), '## 0.22.1\nnothing visible: internals', section('0.22.0', 'Scan')].join('\n\n')}\n`

/** The flow on a calm *Folders* screen over a view state holding `seen`. */
function whatsNewOn({ seen = null as unknown, running = '0.23.0' as string | null, source = SOURCE, load = async (): Promise<unknown> => ({ whats_new_seen: seen }), save = async () => {} } = {}) {
	const saved: ViewStatePatch[] = []
	const said: string[] = []
	const calm = ref(true)
	const folderOpen = ref(false)
	const listOpen = ref(false)
	const openList = vi.fn(() => void (listOpen.value = true))
	const flow = effectScope(true).run(() => useWhatsNew({
		release: { source, running },
		viewState: { loadViewState: load, saveViewState: (patch) => {
			saved.push(patch)
			return save()
		} },
		calm: () => calm.value,
		folderOpen: () => folderOpen.value,
		listOpen: () => listOpen.value,
		openList,
		announce: (text) => said.push(text),
	}))!
	return { flow, saved, said, calm, folderOpen, listOpen, openList, versions: () => flow.notice.value.sections.map(({ version }) => version) }
}

describe('useWhatsNew', () => {
	// spec: APP-007.4
	it('shows nothing on first use and stores the running version once', async () => {
		const { flow, saved, said } = whatsNewOn()
		await flushPromises()

		expect(flow.notice.value.shown).toBe(false)
		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])
		expect(said).toEqual([])
	})

	// spec: APP-007.5, APP-007.10
	it('shows the news after an update, says it once and stores nothing while it only shows', async () => {
		const { flow, saved, said, calm, versions } = whatsNewOn({ seen: '0.21.0' })
		expect(flow.notice.value.shown).toBe(false)
		await flushPromises()

		expect(flow.notice.value).toMatchObject({ shown: true, version: '0.23.0' })
		expect(versions()).toEqual(['0.23.0', '0.22.0'])
		calm.value = false
		await flushPromises()
		calm.value = true
		await flushPromises()

		expect(said).toEqual(['What\'s new in honeycomb 0.23.0: Crop, Export'])
		expect(saved).toEqual([])
	})

	// spec: APP-007.10
	it('goes for good when it is closed and stores the running version', async () => {
		const { flow, saved, calm } = whatsNewOn({ seen: '0.22.1' })
		await flushPromises()

		flow.notice.value.onClose()
		expect(flow.notice.value.shown).toBe(false)
		calm.value = false
		calm.value = true
		flow.notice.value.onClose()
		await flushPromises()

		expect(flow.notice.value.shown).toBe(false)
		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.10
	it('stays closed for the visit when the write fails, and logs it', async () => {
		const failure = new Error('offline')
		const log = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { flow } = whatsNewOn({ seen: '0.22.0', save: () => Promise.reject(failure) })
		await flushPromises()

		flow.notice.value.onClose()
		await flushPromises()

		expect(flow.notice.value.shown).toBe(false)
		expect(log).toHaveBeenCalledWith('Could not store the seen version', { error: failure })
	})

	// spec: APP-007.11
	it('opens the full list and counts that as seen', async () => {
		const { flow, saved, openList } = whatsNewOn({ seen: '0.22.0' })
		await flushPromises()

		flow.notice.value.onMore()
		await flushPromises()

		expect(openList).toHaveBeenCalledOnce()
		expect(flow.notice.value.shown).toBe(false)
		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.11
	it('counts a list opened from the version line, also before the notice could show', async () => {
		const { flow, saved, calm, listOpen } = whatsNewOn({ seen: '0.22.0' })
		calm.value = false
		listOpen.value = true
		await flushPromises()
		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])

		listOpen.value = false
		calm.value = true
		await flushPromises()
		expect(flow.notice.value.shown).toBe(false)
	})

	// spec: APP-007.12
	it('waits for a calm screen, and a folder opened before it showed does not count', async () => {
		const { flow, saved, said, calm, folderOpen } = whatsNewOn({ seen: '0.22.0' })
		calm.value = false
		folderOpen.value = true
		await flushPromises()
		expect([flow.notice.value.shown, said, saved]).toEqual([false, [], []])

		folderOpen.value = false
		calm.value = true
		await flushPromises()
		expect(flow.notice.value.shown).toBe(true)
	})

	// spec: APP-007.10
	it('counts as seen once a folder is opened after it showed', async () => {
		const { flow, saved, calm, folderOpen } = whatsNewOn({ seen: '0.22.0' })
		await flushPromises()

		calm.value = false
		folderOpen.value = true
		await flushPromises()
		folderOpen.value = false
		calm.value = true
		await flushPromises()

		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])
		expect(flow.notice.value.shown).toBe(false)
	})

	// spec: APP-007.6
	it.each(['0.23.0', '0.24.0'])('shows and writes nothing when %s was seen', async (seen) => {
		const { flow, saved } = whatsNewOn({ seen })
		await flushPromises()

		expect(flow.notice.value.shown).toBe(false)
		expect(saved).toEqual([])
	})

	// spec: APP-007.7
	it('moves the seen version on at once when the release has nothing to see', async () => {
		const { flow, saved } = whatsNewOn({ seen: '0.22.0', running: '0.22.1' })
		await flushPromises()

		expect(flow.notice.value.shown).toBe(false)
		expect(saved).toEqual([{ whats_new_seen: '0.22.1' }])
	})

	// spec: APP-007.9
	it.each([
		['the file cannot be read', { source: '<html>', seen: '0.22.0' }],
		['the running version is unknown', { running: null, seen: '0.22.0' }],
		['neither is known', { running: null, seen: null }],
	])('shows and writes nothing when %s', async (_case, options) => {
		const { flow, saved } = whatsNewOn(options)
		await flushPromises()

		expect([flow.notice.value.shown, saved]).toEqual([false, []])
	})

	// spec: APP-007.9
	it('shows and writes nothing when the view state cannot be read, as nobody knows what was seen', async () => {
		const failure = new Error('offline')
		const log = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { flow, saved } = whatsNewOn({ load: () => Promise.reject(failure) })
		await flushPromises()

		expect([flow.notice.value.shown, saved]).toEqual([false, []])
		expect(log).toHaveBeenCalledWith('Could not read the seen version', { error: failure })
	})

	// spec: APP-007.13
	it('closes on Escape only while it shows and the navigation has not the focus', async () => {
		const { flow, saved } = whatsNewOn({ seen: '0.22.0' })
		expect(flow.escape()).toBe(false)
		await flushPromises()
		const navigation = document.createElement('div')
		navigation.className = 'app-navigation'
		const entry = document.createElement('button')
		navigation.append(entry)
		document.body.append(navigation)

		entry.focus()
		expect(flow.escape()).toBe(false)
		entry.blur()
		expect(flow.escape()).toBe(true)

		expect(saved).toEqual([{ whats_new_seen: '0.23.0' }])
		expect(flow.escape()).toBe(false)
	})

	// spec: APP-007.14
	it('lists every release up to the running one, with all points', () => {
		const { flow } = whatsNewOn({ running: '0.23.0' })

		expect(flow.releases.map(({ version, points }) => [version, points.map(({ title }) => title)])).toEqual([['0.23.0', ['Crop.', 'Export.']], ['0.22.0', ['Scan.']]])
	})
})
