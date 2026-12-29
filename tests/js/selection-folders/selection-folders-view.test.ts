// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { Candidate, LatestScan, ScanStatus } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import FolderTree from '../../../src/components/FolderTree.vue'
import FolderDetail from '../../../src/selection-folders/components/FolderDetail.vue'
import PairCard from '../../../src/selection-folders/components/PairCard.vue'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { latest, noRunCalls, noTagCalls, scanStatus } from './selection-folders-fixtures.ts'

const candidate = (folderId: number, name: string, photos: number, kind: Candidate['kind']): Candidate => ({ folderId, path: `/Photos/${name}`, name, photos, kind })
const CANDIDATES = [candidate(100, 'selektion-trip-a-2010', 12, 'selection'), candidate(200, 'Auswahl 2011', 3, 'selection'), candidate(300, 'best-of-2014', 7, 'doubtful')]
const NO_SCAN: LatestScan = { scan: null, folders: [], copies: [] }

/** A fake server that keeps every call; each part can be replaced. */
function fakeApi(overrides: Partial<SelectionFoldersApi> = {}) {
	const calls: string[] = []
	const api: SelectionFoldersApi = {
		candidates: async () => CANDIDATES,
		readAhead: async () => null,
		folder: async (path) => candidate(400, path.split('/').at(-1)!, 5, null),
		latest: async () => NO_SCAN,
		start: async (ids) => {
			calls.push(`start ${ids.join(',')}`)
			return scanStatus({ pass: 'copies', done: false, scannedAt: null, finished: [] })
		},
		run: async () => scanStatus(),
		stop: async () => scanStatus({ stopped: true }),
		...noRunCalls(),
		savePair: async (id, flags) => {
			calls.push(`pair ${id} ${JSON.stringify(flags)}`)
		},
		saveFolder: async (id, changes) => {
			calls.push(`folder ${id} ${JSON.stringify(changes)}`)
		},
		tags: noTagCalls(),
		move: async () => Promise.reject(new Error('unused')),
		trashFolder: async () => Promise.reject(new Error('unused')),
		emptyFolders: async () => [],
		trash: async () => Promise.reject(new Error('unused')),
		photos: async (ids) => {
			calls.push(`photos ${ids.join(',')}`)
			return []
		},
		...overrides,
	}
	return { api, calls }
}

async function mountView(api: SelectionFoldersApi) {
	const module = useSelectionFolders(useJobs(), async () => [], api)
	module.open()
	const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
	await flushPromises()
	return { wrapper, module }
}

const rowsOf = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) => wrapper.findAll('.scope-screen__row').map((row) => [row.attributes('data-folder'), row.findComponent(NcCheckboxRadioSwitch).props('modelValue'), row.find('.scope-screen__facts').text()])
const button = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) => wrapper.findAll('button').find((found) => found.text() === label)!

/** What makes a pair asked for moot before its files are answered. */
const MOVES_ON: [string, (page: Awaited<ReturnType<typeof mountView>>) => unknown][] = [
	['the user went back to the list', ({ wrapper }) => wrapper.find('.folder-detail__back').trigger('click')],
	['the scope screen is shown', ({ wrapper }) => button(wrapper, 'Choose folders').trigger('click')],
	['the tag confirm is open', ({ wrapper }) => wrapper.find('[data-step-tag]').trigger('click')],
	['a pair was changed', ({ wrapper }) => wrapper.findComponent(PairCard).vm.$emit('flags', { excluded: true })],
	['the page was closed', ({ module }) => module.close()],
]

describe('the scope screen', () => {
	// spec: SELFOLDERS-001.2, SELFOLDERS-001.4, SELFOLDERS-001.11
	it('lists the candidates by path, all unticked, and disables Scan with the reason until one is ticked', async () => {
		const { api, calls } = fakeApi({ candidates: async () => [...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow')] })
		const { wrapper } = await mountView(api)

		expect(wrapper.text()).toContain('Found by name in your library · 4 folders')
		expect(rowsOf(wrapper)).toEqual([['/Photos/Auswahl 2011', false, '3 photos'], ['/Photos/best-of-2014', false, '7 photos · not a selection?'], ['/Photos/Diashow Rom 2015', false, '4 photos · Slideshow'], ['/Photos/selektion-trip-a-2010', false, '12 photos']])
		expect(button(wrapper, 'Scan 0 folders').attributes('aria-disabled')).toBe('true')
		expect(wrapper.text()).toContain('Tick at least one folder')

		wrapper.findAllComponents(NcCheckboxRadioSwitch)[1]!.vm.$emit('update:modelValue', true)
		await flushPromises()
		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([false, true, false, false])
		await button(wrapper, 'Scan 1 folder').trigger('click')
		await flushPromises()
		expect(calls).toEqual(['start 300'])
	})

	// spec: SELFOLDERS-001.12
	it('ticks every row with Select all and none with Select none', async () => {
		const { wrapper } = await mountView(fakeApi().api)

		await button(wrapper, 'Select all').trigger('click')
		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([true, true, true])
		expect(button(wrapper, 'Scan 3 folders').attributes('aria-disabled')).toBeUndefined()

		await button(wrapper, 'Select none').trigger('click')
		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([false, false, false])
		expect(button(wrapper, 'Scan 0 folders').attributes('aria-disabled')).toBe('true')
	})

	// spec: SELFOLDERS-001.12
	it('acts on the rows the filter shows only and keeps the ticks of hidden rows', async () => {
		const { wrapper } = await mountView(fakeApi().api)
		const filter = wrapper.find('.scope-screen__filter input')

		await filter.setValue('')
		await button(wrapper, 'Select all').trigger('click')
		await filter.setValue('auswahl')
		await button(wrapper, 'Select none').trigger('click')
		await filter.setValue('')
		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([false, true, true])

		await button(wrapper, 'Select none').trigger('click')
		await filter.setValue('selektion')
		await button(wrapper, 'Select all').trigger('click')
		await filter.setValue('')
		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([false, false, true])
	})

	// spec: SELFOLDERS-001.3
	it('adds any folder ticked through Add a folder…', async () => {
		const { wrapper } = await mountView(fakeApi().api)

		await button(wrapper, 'Add a folder…').trigger('click')
		wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Trips/favourites')
		await flushPromises()

		expect(rowsOf(wrapper)[2]).toEqual(['/Photos/favourites', true, '5 photos'])
		expect(button(wrapper, 'Scan 1 folder').exists()).toBe(true)
		expect(wrapper.findComponent(FolderTree).exists()).toBe(false)
	})

	// spec: SELFOLDERS-001.3
	it('says when a folder could not be added and ticks a listed one again', async () => {
		const failing = await mountView(fakeApi({ folder: async () => Promise.reject(new Error('gone')) }).api)
		await button(failing.wrapper, 'Add a folder…').trigger('click')
		failing.wrapper.findComponent(FolderTree).vm.$emit('toggle', '/x')
		await flushPromises()
		expect(failing.wrapper.text()).toContain('Could not add the folder.')

		const listed = await mountView(fakeApi({ folder: async () => CANDIDATES[2]! }).api)
		await button(listed.wrapper, 'Add a folder…').trigger('click')
		listed.wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos/best-of-2014')
		await flushPromises()
		expect(rowsOf(listed.wrapper).map((row) => row[1])).toEqual([false, true, false])
	})

	// spec: SELFOLDERS-001.5
	it('shows the skeleton, the empty state and a failed load with Try again', async () => {
		const module = useSelectionFolders(useJobs(), async () => [], fakeApi({ candidates: async () => [] }).api)
		module.open()
		const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] } })
		expect(wrapper.find('[data-skeleton]').exists()).toBe(true)
		await flushPromises()
		expect(wrapper.text()).toContain('No selection folders found by name')
		expect(button(wrapper, 'Add a folder…').exists()).toBe(true)

		let fail = true
		const failing = await mountView(fakeApi({ candidates: async () => (fail ? Promise.reject(new Error('offline')) : CANDIDATES) }).api)
		expect(failing.wrapper.text()).toContain('Could not load the selection folders.')
		fail = false
		await button(failing.wrapper, 'Try again').trigger('click')
		await flushPromises()
		expect(rowsOf(failing.wrapper)).toHaveLength(3)

		let lastFails = true
		const last = await mountView(fakeApi({ latest: async () => (lastFails ? Promise.reject(new Error('offline')) : NO_SCAN) }).api)
		expect(last.wrapper.text()).toContain('Could not load the last scan.')
		lastFails = false
		await button(last.wrapper, 'Try again').trigger('click')
		await flushPromises()
		expect(rowsOf(last.wrapper)).toHaveLength(3)
	})

	// spec: SELFOLDERS-001.10, SELFOLDERS-001.11
	it('tells same-named folders apart by their parent and filters them by the full path', async () => {
		const trips = [{ folderId: 400, path: '/2019/2019-10 Rom/Selektion', name: 'Selektion', photos: 4, kind: 'selection' as const }, { folderId: 500, path: '/2019/2019-07 Sardinien/Selektion', name: 'Selektion', photos: 9, kind: 'selection' as const }]
		const { api, calls } = fakeApi({ candidates: async () => trips })
		const { wrapper } = await mountView(api)
		const places = () => wrapper.findAll('.scope-screen__row .folder-place').map((place) => [place.find('.folder-place__parent').text(), place.find('.folder-place__name').text(), place.attributes('data-tip')])

		expect(places()).toEqual([['2019/2019-07 Sardinien', 'Selektion', '2019/2019-07 Sardinien/Selektion'], ['2019/2019-10 Rom', 'Selektion', '2019/2019-10 Rom/Selektion']])
		await wrapper.find('.scope-screen__filter input').setValue('rom')
		expect(rowsOf(wrapper).map((row) => row[0])).toEqual(['/2019/2019-10 Rom/Selektion'])
		expect(wrapper.find('.scope-screen__no-match').exists()).toBe(false)

		await wrapper.find('.scope-screen__filter input').setValue('venedig')
		expect(rowsOf(wrapper)).toEqual([])
		expect(wrapper.find('.scope-screen__no-match').text()).toContain('No folder matches the filter')
		await button(wrapper, 'Clear filter').trigger('click')
		expect(rowsOf(wrapper)).toHaveLength(2)

		await button(wrapper, 'Select all').trigger('click')
		await wrapper.find('.scope-screen__filter input').setValue('rom')
		await button(wrapper, 'Scan 2 folders').trigger('click')
		await flushPromises()
		expect(calls).toEqual(['start 500,400'])
	})
})

describe('the scan on the page', () => {
	// spec: SELFOLDERS-002.14, SELFOLDERS-002.15
	it('shows the first pass at once with Pause and Stop, and the preview when done', async () => {
		let release!: (status: ScanStatus) => void
		const paused = scanStatus({ pass: 'match', done: false, state: 'paused' })
		let server: ScanStatus | null = null
		const { api, calls } = fakeApi({ run: () => new Promise((resolve) => (release = resolve)), pause: async () => (server = paused), resume: async () => (server = scanStatus({ pass: 'match', done: false })), current: async () => server, latest: async () => (calls.length === 0 ? NO_SCAN : latest()) })
		const { wrapper, module } = await mountView(api)

		await button(wrapper, 'Select all').trigger('click')
		wrapper.findAllComponents(NcCheckboxRadioSwitch)[1]!.vm.$emit('update:modelValue', false)
		await flushPromises()
		await button(wrapper, 'Scan 2 folders').trigger('click')
		await flushPromises()
		expect(calls).toEqual(['start 200,100'])
		expect(wrapper.find('[data-scan-run] [data-step-text]').text()).toBe('Reading the copies 3 of 3 photos…')
		expect(wrapper.find('[data-scan-run] [role="progressbar"]').attributes('aria-valuetext')).toBe('3 of 3 photos')
		expect(wrapper.find('[data-scan-run] [data-running]').exists()).toBe(true)
		expect(wrapper.text()).toContain('DocumentID 1 · Content hash 1 · EXIF 0 · Left 1')
		expect(button(wrapper, 'Keep culling').exists()).toBe(true)
		expect(wrapper.find('[data-close-window]').text()).toBe('The scan runs on the server. You can close this window.')

		await button(wrapper, 'Pause').trigger('click')
		expect(button(wrapper, 'Pausing…').attributes('aria-disabled')).toBe('true')
		release(paused)
		await flushPromises()
		expect(wrapper.find('[data-scan-run] [data-step-text]').text()).toBe('Paused')
		expect(wrapper.find('[data-scan-run] [data-running]').exists()).toBe(false)
		expect(wrapper.find('[data-close-window]').exists()).toBe(false)
		await button(wrapper, 'Resume').trigger('click')
		await flushPromises()
		release(scanStatus())
		await flushPromises()

		expect(module.scan.status.value).toBe('done')
		expect(wrapper.find('[data-scan-run] [data-step-text]').text()).toBe('Scanned 3 photos')
		expect(wrapper.find('[data-totals]').text()).toContain('2 folders · 5 photos')
		expect(button(wrapper, 'Scan again').exists()).toBe(true)
	})

	// spec: SELFOLDERS-001.6, SELFOLDERS-002.17
	it('shows the last scan without scanning, and Scan again scans its folders', async () => {
		const { api, calls } = fakeApi({ latest: async () => latest() })
		const { wrapper } = await mountView(api)

		expect(wrapper.text()).toMatch(/Scanned .+ · 2 folders/)
		expect(calls).toEqual([])
		await button(wrapper, 'Scan again').trigger('click')
		await flushPromises()
		expect(calls).toEqual(['start 100,200'])
	})

	// spec: SELFOLDERS-001.6
	it('goes back to the scope screen with the scanned folders ticked', async () => {
		const { wrapper } = await mountView(fakeApi({ latest: async () => latest(), candidates: async () => [...CANDIDATES.slice(0, 1), candidate(200, 'best-of', 1, 'doubtful')] }).api)

		await button(wrapper, 'Choose folders').trigger('click')
		await flushPromises()

		expect(rowsOf(wrapper).map((row) => row[1])).toEqual([true, true])
	})

	// spec: SELFOLDERS-002.16
	it('offers Resume for a scan a reload left', async () => {
		const left = scanStatus({ pass: 'match', done: false, state: 'failed', scannedAt: null, copies: 2010, passes: { library: { done: 1, total: 1 }, copies: { done: 1, total: 1 }, match: { done: 1240, total: 2010 } } })
		const { wrapper, module } = await mountView(fakeApi({ latest: async () => ({ ...latest(), scan: left }), resume: async () => ({ ...left, state: 'running' }) }).api)

		expect(wrapper.find('[data-interrupted-scan]').text()).toContain('The scan stopped at 1,240 of 2,010 photos.')
		await button(wrapper, 'Resume').trigger('click')
		await flushPromises()
		expect(module.scan.status.value).toBe('done')
	})

	// spec: SELFOLDERS-002.39
	it('says that a run failed, again after a Resume that did not help', async () => {
		const failed = scanStatus({ pass: 'match', done: false, state: 'failed', scannedAt: null, copies: 10, passes: { library: { done: 1, total: 1 }, copies: { done: 1, total: 1 }, match: { done: 4, total: 10 } } })
		const { wrapper, module } = await mountView(fakeApi({ latest: async () => ({ ...latest(), scan: failed }), current: async () => failed, resume: async () => ({ ...failed, state: 'running' }), run: async () => Promise.reject(new Error('offline')), wait: async () => undefined }).api)

		expect(wrapper.find('[data-interrupted-scan]').text()).toContain('The scan failed at 4 of 10 photos.')
		await button(wrapper, 'Resume').trigger('click')
		await flushPromises()

		expect(module.scan.broken.value).toBe('failed')
		expect(wrapper.find('[data-scan-run] [data-step-text]').text()).toBe('The scan failed at 4 of 10 photos.')
		expect(wrapper.find('[data-interrupted-scan]').text()).toContain('The scan failed at 4 of 10 photos.')
	})

	// spec: SELFOLDERS-002.39
	it('says when the server does not answer', async () => {
		const running = scanStatus({ pass: 'match', done: false })
		const offline = async () => Promise.reject(new Error('offline'))
		const { wrapper } = await mountView(fakeApi({ latest: async () => ({ ...latest(), scan: running }), current: offline, run: offline, wait: async () => undefined }).api)

		expect(wrapper.find('[data-interrupted-scan]').text()).toContain('The server does not answer. The scan may still run there.')
		expect(button(wrapper, 'Resume').exists()).toBe(true)
	})

	// spec: SELFOLDERS-001.6, SELFOLDERS-002.16
	it('shows the run and not the old result when it opens during one', async () => {
		const running = scanStatus({ pass: 'copies', done: false, scannedAt: null, passes: { library: { done: 0, total: 9 }, copies: { done: 2, total: 9 }, match: { done: 0, total: 9 } } })
		const { wrapper } = await mountView(fakeApi({ current: async () => running, latest: async () => ({ ...latest(), scan: running }), run: () => new Promise(() => undefined) }).api)

		expect(wrapper.find('[data-scan-run] [role="progressbar"]').attributes('aria-valuetext')).toBe('2 of 9 photos')
		expect(button(wrapper, 'Pause').element.closest('[inert]')).toBeNull()
		expect(button(wrapper, 'Scan again').element.closest('[inert]')).not.toBeNull()
	})
})

describe('the preview', () => {
	// spec: SELFOLDERS-003.1, SELFOLDERS-003.2, SELFOLDERS-003.3
	it('lists every folder with its bar, and unticking leaves it out of the totals and is kept', async () => {
		const { api, calls } = fakeApi({ latest: async () => latest() })
		const { wrapper } = await mountView(api)
		const folders = () => wrapper.findAll('.folder-list__row').map((row) => [row.attributes('data-folder'), row.find('.folder-list__count').text(), row.find('.class-bar__legend').text()])

		expect(folders()).toEqual([['/Photos/selektion-trip-a-2010', '4 photos', '1 identical, 1 re-encoded, 1 edited, 1 DNG only'], ['/Photos/Auswahl 2011', '1 photo', '1 no original']])
		expect(wrapper.find('[data-totals]').findAll('[data-class]').map((segment) => segment.attributes('data-class'))).toEqual(['identical', 're-encoded', 'edited', 'dng-only', 'no-original'])

		wrapper.find('.folder-list__row').findComponent(NcCheckboxRadioSwitch).vm.$emit('update:modelValue', false)
		await flushPromises()

		expect(wrapper.find('[data-totals]').text()).toContain('1 folder · 1 photo')
		expect(calls).toEqual(['folder 100 {"included":false}'])
	})

	// spec: SELFOLDERS-003.3
	it('takes a change back when it could not be saved', async () => {
		const { wrapper } = await mountView(fakeApi({ latest: async () => latest(), saveFolder: async () => Promise.reject(new Error('offline')) }).api)

		wrapper.find('.folder-list__row').findComponent(NcCheckboxRadioSwitch).vm.$emit('update:modelValue', false)
		await flushPromises()

		expect(wrapper.find('[data-totals]').text()).toContain('2 folders · 5 photos')
		expect(wrapper.text()).toContain('Could not save the change. It was taken back.')
	})

	// spec: SELFOLDERS-003.4, SELFOLDERS-003.12
	it('opens a folder\'s detail beside the list with the open row marked, and closes it', async () => {
		const { wrapper } = await mountView(fakeApi({ latest: async () => latest() }).api)

		await wrapper.find('.folder-list__open').trigger('click')

		expect(wrapper.find('.folder-list__open').attributes('aria-current')).toBe('true')
		expect(wrapper.find('.selection-folders__split--open').exists()).toBe(true)
		const detail = wrapper.findComponent(FolderDetail)
		expect(detail.find('.folder-detail__title').text()).toBe('trip-a-2010')
		await detail.find('.folder-detail__back').trigger('click')
		expect(wrapper.findComponent(FolderDetail).exists()).toBe(false)
	})

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.10
	it('keeps a pair\'s flags and a folder\'s trip on the server', async () => {
		const { api, calls } = fakeApi({ latest: async () => latest() })
		const { wrapper } = await mountView(api)
		await wrapper.find('.folder-list__open').trigger('click')
		const detail = wrapper.findComponent(FolderDetail)

		detail.vm.$emit('pairFlags', 1, { excluded: true })
		detail.vm.$emit('trip', 'Asia 2009')
		await flushPromises()

		expect(calls).toEqual(['pair 1 {"excluded":true}', 'folder 100 {"trip":"Asia 2009"}'])
		expect(wrapper.find('[data-tag]').text()).toBe('Tag: Selektion/Asia 2009')
	})

	// spec: SELFOLDERS-003.13
	it('switches a folder\'s kind on the server and its tag prefix at once', async () => {
		const { api, calls } = fakeApi({ latest: async () => latest() })
		const { wrapper } = await mountView(api)
		await wrapper.find('.folder-list__open').trigger('click')

		wrapper.findComponent(FolderDetail).vm.$emit('kind', 'slideshow')
		await flushPromises()

		expect(calls).toEqual(['folder 100 {"kind":"slideshow"}'])
		expect(wrapper.find('[data-tag]').text()).toBe('Tag: Diashow/trip-a-2010')
	})

	// spec: SELFOLDERS-003.6, SELFOLDERS-003.14
	it('asks the server for a pressed pair\'s files and keeps the open folder where it is', async () => {
		const { api, calls } = fakeApi({ latest: async () => latest() })
		const { wrapper, module } = await mountView(api)
		await wrapper.find('.folder-list__open').trigger('click')

		await wrapper.find('button.pair-card__open').trigger('click')
		await flushPromises()

		expect(calls).toEqual(['photos 1,10'])
		expect(module.viewer.shown.value).toBeNull()
		expect(wrapper.findComponent(FolderDetail).exists()).toBe(true)
	})

	// spec: SELFOLDERS-003.16
	it.each(MOVES_ON)('opens nothing once %s while the files were asked', async (_when, moveOn) => {
		let answer!: (entries: never[]) => void
		const { api } = fakeApi({ latest: async () => latest(), photos: () => new Promise((resolve) => (answer = resolve)) })
		const page = await mountView(api)
		await page.wrapper.find('.folder-list__open').trigger('click')
		await page.wrapper.find('button.pair-card__open').trigger('click')
		expect(page.module.viewer.opening.value).toBe(1)

		await moveOn(page)
		await flushPromises()

		expect(page.module.viewer.opening.value).toBeNull()
		answer([])
		await flushPromises()
		expect(page.module.viewer.shown.value).toBeNull()
	})

	// spec: SELFOLDERS-002.15
	it('goes back to the cull', async () => {
		const { wrapper } = await mountView(fakeApi().api)
		await button(wrapper, 'Back to the cull').trigger('click')
		expect(wrapper.emitted('back')).toEqual([[]])
	})
})

describe('useSelectionFolders', () => {
	// spec: SELFOLDERS-001.1
	it('registers the scan job, reads the last scan on every open, and closes', async () => {
		let reads = 0
		const jobs = useJobs()
		const module = useSelectionFolders(jobs, async () => [], fakeApi({ latest: async () => {
			reads++
			return NO_SCAN
		}, run: () => new Promise(() => undefined) }).api)

		module.open()
		await flushPromises()
		expect([module.shown.value, reads]).toEqual([true, 1])
		module.scan.start([100]).catch(() => undefined)
		await flushPromises()
		module.close()
		module.open()
		await flushPromises()

		expect(reads).toBe(3)
		expect(jobs.rows.value.map((row) => [row.kind, row.status])).toEqual([['selection-folders-scan', 'running']])
		module.view.onBack()
		expect(module.shown.value).toBe(false)
		expect(module.view.module.scan).toBe(module.scan)
	})

	/** The app shell's seams that keep the error toasts and hand out the page's showing. */
	function shell() {
		const errors: string[] = []
		const shown = new Set<() => void>()
		const seams: TaggingSeams = {
			list: async () => ({ entries: [], truncated: false }),
			pairing: () => ({ rawExtensions: [], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
			toast: { show: () => undefined, showError: (text) => errors.push(text) },
			onShown: (run) => {
				shown.add(run)
				return () => shown.delete(run)
			},
		}
		return { seams, errors, shown }
	}

	// spec: SELFOLDERS-002.15
	it.each([
		['pause', 'running', 'Could not pause the scan. Try again.'],
		['resume', 'paused', 'Could not resume the scan. Try again.'],
		['stop', 'paused', 'Could not stop the scan. Try again.'],
	] as const)('says in an error toast that a %s did not get through', async (ask, state, text) => {
		const { seams, errors } = shell()
		const now = scanStatus({ state, done: false, pass: 'match' })
		const offline = () => Promise.reject(new Error('offline'))
		const module = useSelectionFolders(useJobs(), async () => [], fakeApi({ current: async () => now, run: async () => now, pause: offline, resume: offline, stop: offline }).api, seams)
		await flushPromises()

		await module.scan[ask]()
		await flushPromises()

		expect(errors).toEqual([text])
	})

	// spec: SELFOLDERS-002.42
	it('looks at the run again each time the page is shown, until the app is gone', async () => {
		const { seams, shown } = shell()
		let run: ScanStatus | null = scanStatus()
		const jobs = useJobs()
		const scope = effectScope()
		scope.run(() => useSelectionFolders(jobs, async () => [], fakeApi({ current: async () => run }).api, seams))
		await flushPromises()
		expect(jobs.rows.value.map((row) => row.status)).toEqual(['done'])

		run = null
		shown.forEach((look) => look())
		await flushPromises()
		expect(jobs.rows.value).toEqual([])

		scope.stop()
		expect(shown.size).toBe(0)
	})
})

describe('the hand-off from Duplicates', () => {
	/** The module opened by *Open in Selection folders* on the folder, its page mounted as the shell does once it is shown. */
	async function handOff(api: SelectionFoldersApi, folder: { folderId: number, path: string }) {
		const module = useSelectionFolders(useJobs(), async () => [], api)
		module.openFolder(folder)
		const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
		await flushPromises()
		return { module, wrapper }
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.15
	it('opens the detail of a folder the latest scan lists', async () => {
		const { module, wrapper } = await handOff(fakeApi({ latest: async () => latest() }).api, { folderId: 200, path: 'Photos/Auswahl 2011' })

		expect(module.shown.value).toBe(true)
		expect(module.scopeStart.value).toBeNull()
		expect(wrapper.findComponent(FolderDetail).props('preview').folder.folderId).toBe(200)
	})

	// spec: SELFOLDERS-001.14
	it.each([
		['a listed folder', 200, 'Photos/Auswahl 2011', 'H2'],
		['a folder the scan does not list', 600, 'Photos/Diashow Rom 2015', 'BUTTON'],
	])('takes the focus into the page (not the body) and settles after the hand-off to %s', async (_name, folderId, path, focused) => {
		const { api } = fakeApi({ latest: async () => latest(), candidates: async () => [...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow')] })
		const { wrapper } = await handOff(api, { folderId, path })

		expect(document.activeElement?.tagName).toBe(focused)
		expect(wrapper.element.contains(document.activeElement)).toBe(true)
		expect(wrapper.attributes('data-settled')).toBeDefined()
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('settles only once the focus is on the scan button', async () => {
		let answer: (found: Candidate[]) => void = () => undefined
		const { api } = fakeApi({ latest: async () => latest(), candidates: () => new Promise<Candidate[]>((resolve) => (answer = resolve)) })
		const { wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		answer([...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow')])
		await flushPromises()

		expect(wrapper.attributes('data-settled')).toBeDefined()
		expect(document.activeElement?.tagName).toBe('BUTTON')
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('settles when the candidates cannot be read', async () => {
		let fail: (error: Error) => void = () => undefined
		const { api } = fakeApi({ latest: async () => latest(), candidates: () => new Promise<Candidate[]>((_resolve, reject) => (fail = reject)) })
		const { wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		fail(new Error('unreadable'))
		await flushPromises()

		expect(wrapper.attributes('data-settled')).toBeDefined()
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('waits again for the focus of a second start on the open page', async () => {
		const found = [...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow'), candidate(601, 'Diashow Wien 2016', 4, 'slideshow')]
		let reads = 0
		let answer: (found: Candidate[]) => void = () => undefined
		const { api } = fakeApi({ latest: async () => latest(), candidates: () => (++reads === 1 ? Promise.resolve(found) : new Promise<Candidate[]>((resolve) => (answer = resolve))) })
		const { module, wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })
		expect(wrapper.attributes('data-settled')).toBeDefined()

		await module.openFolder({ folderId: 601, path: 'Photos/Diashow Wien 2016' })
		await flushPromises()
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		answer(found)
		await flushPromises()

		expect(wrapper.attributes('data-settled')).toBeDefined()
		expect(rowsOf(wrapper).filter((row) => row[1] === true).map((row) => row[0])).toEqual(['/Photos/Diashow Wien 2016'])
		expect(document.activeElement?.tagName).toBe('BUTTON')
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('settles only after the heading of a handed-off detail has the focus', async () => {
		const settledAtFocus: (string | undefined)[] = []
		const focus = HTMLElement.prototype.focus
		const spy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function(this: HTMLElement) {
			if (this.tagName === 'H2') {
				settledAtFocus.push(this.closest<HTMLElement>('.selection-folders-page')?.dataset.settled)
			}
			focus.call(this)
		})
		const { wrapper } = await handOff(fakeApi({ latest: async () => latest() }).api, { folderId: 200, path: 'Photos/Auswahl 2011' })

		expect(settledAtFocus).toEqual([undefined])
		expect(wrapper.attributes('data-settled')).toBeDefined()
		spy.mockRestore()
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('does not settle while the hand-off still reads and the focus is on the body', async () => {
		let answer: (ids: number[]) => void = () => undefined
		const { api } = fakeApi({ latest: async () => latest(), emptyFolders: () => new Promise<number[]>((resolve) => (answer = resolve)), candidates: async () => [...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow')] })
		const { wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })
		expect(document.activeElement).toBe(document.body)
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		answer([])
		await flushPromises()

		expect(document.activeElement?.tagName).toBe('BUTTON')
		expect(wrapper.attributes('data-settled')).toBeDefined()
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('settles without the button focus when the last scan cannot be read', async () => {
		let fail: (error: Error) => void = () => undefined
		const { api } = fakeApi({ latest: () => new Promise<LatestScan>((_resolve, reject) => (fail = reject)) })
		const { wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		fail(new Error('unreadable'))
		await flushPromises()

		expect(wrapper.attributes('data-settled')).toBeDefined()
		expect(document.activeElement?.tagName).not.toBe('BUTTON')
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.14
	it('opens the scope screen with only a folder the scan does not list ticked', async () => {
		const { api } = fakeApi({ latest: async () => latest(), candidates: async () => [...CANDIDATES, candidate(600, 'Diashow Rom 2015', 4, 'slideshow')] })
		const { module, wrapper } = await handOff(api, { folderId: 600, path: 'Photos/Diashow Rom 2015' })

		expect(module.scopeStart.value).toEqual({ path: '/Photos/Diashow Rom 2015', mode: 'only' })
		expect(wrapper.findComponent(FolderDetail).exists()).toBe(false)
		expect(rowsOf(wrapper).filter((row) => row[1] === true).map((row) => row[0])).toEqual(['/Photos/Diashow Rom 2015'])
	})
})

describe('the page from the folder menu', () => {
	// spec: SELFOLDERS-001.13
	it('focuses its heading where the scope screen starts inside a folder', async () => {
		const module = useSelectionFolders(useJobs(), async () => [], fakeApi().api)
		module.folderMenu.prepare()
		await flushPromises()
		module.folderMenu.entry({ path: '/Photos', photos: 0, rateable: true })!.run()
		const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
		await flushPromises()

		expect(document.activeElement?.tagName).toBe('H2')
		expect(document.activeElement?.textContent?.trim()).toBe('Selection folders')
		wrapper.unmount()
	})

	// spec: SELFOLDERS-001.13
	it('marks data-settled once the last scan is loaded, not before', async () => {
		let answer: (scan: LatestScan) => void = () => undefined
		const { api } = fakeApi({ latest: () => new Promise<LatestScan>((resolve) => (answer = resolve)) })
		const module = useSelectionFolders(useJobs(), async () => [], api)
		module.open()
		const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
		await flushPromises()
		expect(wrapper.attributes('data-settled')).toBeUndefined()

		answer(NO_SCAN)
		await flushPromises()

		expect(wrapper.attributes('data-settled')).toBeDefined()
		wrapper.unmount()
	})
})
