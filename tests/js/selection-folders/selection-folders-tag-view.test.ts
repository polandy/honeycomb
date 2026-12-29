// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { TagLogEntry, TagRun, TagStatus } from '../../../src/selection-folders/tag-run-api.ts'
import type { TagRunApi } from '../../../src/selection-folders/tag-run.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import FolderDetail from '../../../src/selection-folders/components/FolderDetail.vue'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { latestWithEtags, noRunCalls, noTagCalls, scanStatus, tagStatus } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'
const refusal = (error: string) => () => Promise.reject(Object.assign(new Error(error), { response: { status: 409, data: { error } } }))

/** How the server answers. */
interface Options {
	/** Every photo fails as changed since it was read. */
	readonly failing?: boolean
	/** Waits before each chunk. */
	readonly gate?: () => Promise<void>
	/** The files no longer in the user's files. */
	readonly gone?: readonly number[]
	/** The run the server has when the app opens. */
	readonly on?: TagStatus
	readonly tags?: Partial<TagRunApi>
	readonly calls?: Partial<SelectionFoldersApi>
}

/** A server that keeps the run log the way the real one does and handles every photo in one chunk. */
function setup(initial: TagRun | null = null, { failing = false, gate, gone = [], on, tags = {}, calls = {} }: Options = {}) {
	let log: TagRun | null = initial
	let current: TagStatus | null = on ?? null
	let sent: readonly { readonly folderId: number, readonly fileId: number, readonly path: string, readonly tags: readonly string[] }[] = []
	const started: string[] = []
	const toasts: string[] = []
	const row = (action: string) => ({ folderId, fileId, tags: added }: { folderId: number, fileId: number, tags: readonly string[] }): TagLogEntry => ({ folderId, fileId, tags: added, action, recordedAt: 1, removedAt: null })
	const chunk = async (): Promise<TagStatus> => {
		await gate?.()
		if (current!.state !== 'running') {
			return current!
		}
		if (current!.mode === 'remove') {
			log = { ...log!, entries: log!.entries.filter((entry) => !current!.folders.includes(entry.folderId)) }
			current = { ...current!, state: 'done', done: current!.total }
			return current
		}
		const failed = sent.filter((target) => failing || gone.includes(target.fileId))
		log = { runId: 'run1', folders: [100, 200], startedAt: 1, entries: [...(log?.entries ?? []), ...sent.map((target) => row(failed.includes(target) ? 'skipped' : 'tagged')(target))] }
		current = { ...current!, state: 'done', done: sent.length - failed.length, failedCount: failed.length, failed: failed.map(({ fileId, path }) => ({ fileId, path, reason: gone.includes(fileId) ? 'missing' as const : 'changed' as const })) }
		return current
	}
	const ask = (state: TagStatus['state']) => async () => (current = { ...current!, state })
	const api: SelectionFoldersApi = {
		photos: async () => Promise.reject(new Error('unused')),
		candidates: async () => [],
		readAhead: async () => null,
		folder: async () => Promise.reject(new Error('unused')),
		latest: async () => latestWithEtags(),
		start: async () => Promise.reject(new Error('unused')),
		run: async () => Promise.reject(new Error('unused')),
		stop: async () => Promise.reject(new Error('unused')),
		...noRunCalls(),
		savePair: async () => {},
		saveFolder: async () => {},
		tags: {
			...noTagCalls(),
			start: async (folders, targets) => {
				started.push(`tag ${targets.length}`)
				sent = targets
				return (current = tagStatus({ state: 'running', folders, done: 0, total: targets.length }))
			},
			remove: async (folders) => {
				started.push(`remove ${folders.join(',')}`)
				return (current = tagStatus({ state: 'running', mode: 'remove', folders, done: 0, total: new Set(log!.entries.map((entry) => entry.fileId)).size }))
			},
			retry: async () => {
				started.push('retry')
				return (current = { ...current!, state: 'running', failedCount: 0, failed: [] })
			},
			run: chunk,
			pause: ask('paused'),
			resume: ask('running'),
			stop: ask('stopped'),
			current: async () => current,
			latest: async () => log,
			...tags,
		},
		move: async () => Promise.reject(new Error('unused')),
		trashFolder: async () => Promise.reject(new Error('unused')),
		emptyFolders: async () => [],
		trash: async () => Promise.reject(new Error('unused')),
		...calls,
	}
	const seams: TaggingSeams = {
		list: async () => Promise.reject(new Error('unused')),
		pairing: () => ({ rawExtensions: ['dng'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
		toast: { show: (text) => toasts.push(text), showError: (text) => toasts.push(`error: ${text}`) },
	}
	return { api, seams, started, toasts }
}

async function mountView(fixture: ReturnType<typeof setup>) {
	const module = useSelectionFolders(useJobs(), async () => [], fixture.api, fixture.seams)
	module.open()
	const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
	await flushPromises()
	return { wrapper, module }
}

const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll('button')].find((found) => found.textContent.trim() === label)

afterEach(() => {
	document.body.replaceChildren()
})

describe('the step footer and the tag confirm', () => {
	// spec: SELFOLDERS-004.4
	it('shows the stepper, the buttons with their counts and the locked step 2', async () => {
		const { wrapper } = await mountView(setup())

		const footer = wrapper.find('[data-step-footer]')
		expect(footer.text()).toContain('1 Scan')
		expect(footer.text()).toContain('2 Tag originals')
		expect(footer.text()).toContain('3 Trash copies')
		expect(footer.find('[data-step-tag]').text()).toBe('1 · Tag 6 photos')
		expect(footer.find('[data-step-trash]').text()).toBe('2 · Trash 2 copies')
		expect(footer.find('[data-step-trash]').attributes('aria-disabled')).toBe('true')
		expect(footer.find('[data-step-hint]').text()).toBe('Step 2 unlocks when the tags are written.')
	})

	// spec: SELFOLDERS-004.4
	it('opens a confirm with the four lines and writes nothing on Cancel', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()

		const dialog = document.body
		expect(dialog.textContent).toContain('Tag 6 photos?')
		expect(dialog.textContent).toContain('Adds Selektion/<trip> to the XMP of')
		expect([...dialog.querySelectorAll('[data-tag-lines] li')].map((line) => line.textContent.trim())).toEqual([
			'2 originals of identical and re-encoded copies',
			'2 originals and edited copies (the copies also get Derivative)',
			'1 originals of DNG-only copies, in their RAW\'s sidecar',
			'1 copies without an original',
		])
		expect(dialog.textContent).toContain('No file moves in this step.')
		expect(dialog.querySelector('[data-tag-close-window]')!.textContent.trim()).toBe('The tags are written on the server. You can close this window.')
		buttonIn(dialog, 'Cancel')!.click()
		await flushPromises()

		expect(document.body.textContent).not.toContain('Tag 6 photos?')
		expect(fixture.started).toEqual([])
	})
})

describe('the tag run on the page', () => {
	// spec: SELFOLDERS-004.5, SELFOLDERS-004.7, SELFOLDERS-004.8
	it('tags after the confirm, ends with the line and a toast, fixes the tag and removes the tags again', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 6 photos')
		expect(fixture.toasts).toEqual(['Tagged 6 photos'])
		expect(fixture.started).toEqual(['tag 6'])
		wrapper.findComponent({ name: 'FolderList' }).vm.$emit('open', 100)
		await flushPromises()
		expect(wrapper.findComponent(FolderDetail).find('[data-tag-fixed]').text()).toBe('Remove these tags first to change the tag')

		await wrapper.findAll('button').find((found) => found.text() === 'Remove these tags')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Removed the tags from 6 photos')
		expect(fixture.started).toEqual(['tag 6', 'remove 100,200'])
		expect(wrapper.findComponent(FolderDetail).find('[data-tag-fixed]').exists()).toBe(false)
	})

	// spec: SELFOLDERS-004.7
	it('offers Remove these tags for the tags of an earlier run after a reload', async () => {
		const entries: TagLogEntry[] = [{ folderId: 100, fileId: 10, tags: [TAG], action: 'tagged', recordedAt: 1, removedAt: null }]
		const { wrapper } = await mountView(setup({ runId: 'run1', folders: [100], startedAt: 1, entries }))

		expect(wrapper.find('[data-tags-written]').text()).toContain('Tagged 1 photo')
		expect(wrapper.find('[data-remove-tags]').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: SELFOLDERS-004.5
	it('says nothing was tagged when the run could not start', async () => {
		const fixture = setup(null, { tags: { start: async () => Promise.reject(new Error('down')) } })
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Could not tag the photos. Nothing was tagged. Try again.')
		expect(fixture.toasts).toEqual(['error: Could not tag the photos. Nothing was tagged. Try again.'])
	})
})

describe('the ends of a run on the page', () => {
	async function tagged(fixture: ReturnType<typeof setup>) {
		const mounted = await mountView(fixture)
		await mounted.wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()
		return mounted
	}

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
	it('ends partial with an error toast, lists each failed file with its reason under Details and retries', async () => {
		const fixture = setup(null, { failing: true })
		const { wrapper } = await tagged(fixture)

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 0 photos · 6 failed')
		expect(fixture.toasts).toEqual(['error: Tagged 0 photos · 6 failed'])
		expect(document.body.querySelector('[data-left-photos]')).toBeNull()

		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()
		expect(document.body.querySelectorAll('[data-left-photos] li')).toHaveLength(6)
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain('changed since it was read')

		buttonIn(document.body, 'Try failed files again')!.click()
		await flushPromises()
		expect(fixture.started).toEqual(['tag 6', 'retry'])
		expect(fixture.toasts).toHaveLength(2)
	})

	// spec: SELFOLDERS-004.5
	it('shows the running line with Stop while a chunk is in flight', async () => {
		let release = () => {}
		const fixture = setup(null, { gate: () => new Promise<void>((resolve) => {
			release = resolve
		}) })
		const { wrapper } = await mountView(fixture)
		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagging 0 of 6 photos…')
		expect(wrapper.find('[data-step-tag]').attributes('aria-disabled')).toBe('true')
		await wrapper.findAll('button').find((found) => found.text() === 'Stop')!.trigger('click')
		await flushPromises()
		release()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Stopped: tagged 0 of 6 photos')
		expect(fixture.toasts).toEqual(['Stopped: tagged 0 of 6 photos'])
	})

	// spec: SELFOLDERS-004.9
	it('names a photo that is gone with Scan again, and offers no retry that cannot succeed', async () => {
		const { wrapper } = await tagged(setup(null, { gone: [10] }))

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 5 photos · 1 failed')
		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()

		expect(document.body.querySelector('[data-left-photos]')!.textContent.trim()).toBe('/Photos/01-city-a/IMG_3107.jpg: no longer in your files; scan again')
		expect(buttonIn(document.body, 'Try failed files again')).toBeUndefined()
		expect(document.body.querySelector('[role="dialog"]')!.textContent).toContain('Scan again')
	})

	// spec: SELFOLDERS-005.1, SELFOLDERS-005.13
	it('unlocks step 2 with every copy after step 1, after a second press, and without only the copy of a gone original', async () => {
		const { wrapper } = await tagged(setup())
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: step 2 moves 2 copies to trash')

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-step-trash]').text()).toBe('2 · Trash 2 copies')
		expect(wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBeUndefined()
		wrapper.unmount()

		const partial = await tagged(setup(null, { gone: [10] }))
		expect(partial.wrapper.find('[data-step-trash]').text()).toBe('2 · Trash 1 copy')
		expect(partial.wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: SELFOLDERS-004.7
	it('does nothing for Remove these tags without a logged tag, and tells nothing without the seams', async () => {
		const fixture = setup(null, { tags: { start: async () => Promise.reject(new Error('down')) } })
		const module = useSelectionFolders(useJobs(), async () => [], fixture.api, null)

		await module.untag()
		await module.tag([{ folderId: 100, fileId: 10, path: '/Photos/a.jpg', tags: [TAG] }], [100])

		expect(fixture.started).toEqual([])
		expect(module.tagging.status.value).toBe('failed')
		expect(fixture.toasts).toEqual([])
	})
})

describe('a tag run the server went on with', () => {
	// spec: SELFOLDERS-004.17
	it('shows a run that ended with the page closed, its failed photos under Details, without a toast', async () => {
		const failed = [{ fileId: 10, path: '/Photos/01-city-a/IMG_3107.jpg', reason: 'unsafe' as const }]
		const fixture = setup(null, { on: tagStatus({ total: 6, done: 5, failedCount: 1, failed }) })
		const { wrapper } = await mountView(fixture)

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 5 photos · 1 failed')
		expect(fixture.toasts).toEqual([])
		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()
		expect(document.body.querySelector('[data-left-photos]')!.textContent.trim()).toBe('/Photos/01-city-a/IMG_3107.jpg: its sidecar cannot be changed safely')
	})

	// spec: SELFOLDERS-004.14, SELFOLDERS-004.17
	it('keeps the end of a run in the footer that the page found going', async () => {
		const failed = [{ fileId: 10, path: '/a.jpg', reason: 'changed' as const }]
		const fixture = setup(null, { on: tagStatus({ state: 'running', total: 6, done: 2 }), tags: { run: async () => tagStatus({ total: 6, done: 5, failedCount: 1, failed }) } })
		const { wrapper } = await mountView(fixture)

		expect(fixture.toasts).toEqual(['error: Tagged 5 photos · 1 failed'])
		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 5 photos · 1 failed')
		expect(wrapper.find('[data-run-details]').exists()).toBe(true)
	})

	// spec: SELFOLDERS-004.17
	it('says that the tag run may go on when the server does not answer', async () => {
		let asked = 0
		const fail = async () => Promise.reject(new Error('offline'))
		const fixture = setup(null, { tags: { run: fail, wait: async () => undefined, current: async () => (asked++ === 0 ? tagStatus({ state: 'running', done: 0 }) : fail()) } })
		const { wrapper } = await mountView(fixture)

		const lost = 'The server does not answer. The tag run may still go on there.'
		expect(fixture.toasts).toEqual([`error: ${lost}`])
		expect(wrapper.find('[data-tag-run]').text()).toContain(lost)
	})

	// spec: SELFOLDERS-004.14, SELFOLDERS-004.17
	it('offers Resume in the footer for a paused run and keeps the steps blocked', async () => {
		const { wrapper } = await mountView(setup(null, { on: tagStatus({ state: 'paused', total: 6, done: 2 }) }))

		expect(wrapper.find('[data-step-text]').text()).toBe('Paused')
		expect(wrapper.find('[data-running]').exists()).toBe(false)
		expect(wrapper.find('[data-step-tag]').attributes('aria-disabled')).toBe('true')
		expect(buttonIn(wrapper.find('[data-tag-run]').element, 'Stop')).toBeUndefined()
		buttonIn(wrapper.find('[data-tag-run]').element, 'Resume')!.click()
		await flushPromises()

		expect(wrapper.find('[data-step-text]').text()).not.toBe('Paused')
	})

	// spec: SELFOLDERS-004.17
	it.each([
		['tag', 'Tagging failed at 2 of 6 photos.'],
		['remove', 'Removing the tags failed at 2 of 6 photos.'],
	] as const)('says where a %s run broke and goes on from there with Resume', async (mode, text) => {
		const { wrapper } = await mountView(setup(null, { on: tagStatus({ state: 'failed', mode, total: 6, done: 1, failedCount: 1 }), tags: { run: async () => tagStatus({ mode, total: 6, done: 6 }) } }))

		expect(wrapper.find('[data-step-text]').text()).toBe(text)
		buttonIn(wrapper.find('[data-tag-run]').element, 'Resume')!.click()
		await flushPromises()
		expect(wrapper.find('[data-step-text]').text()).toBe(mode === 'tag' ? 'Tagged 6 photos' : 'Removed the tags from 6 photos')
	})

	// spec: SELFOLDERS-004.17
	it.each([
		['pause', 'running', 'Could not pause the tag run. Try again.'],
		['resume', 'paused', 'Could not resume the tag run. Try again.'],
		['stop', 'paused', 'Could not stop the tag run. Try again.'],
	] as const)('says in an error toast that a %s did not get through', async (ask, state, text) => {
		const fixture = setup(null, { on: tagStatus({ state }), tags: { run: async () => tagStatus({ state }), [ask]: async () => Promise.reject(new Error('offline')) } })
		const { module } = await mountView(fixture)

		await module.tagging[ask]()
		await flushPromises()
		expect(fixture.toasts).toEqual([`error: ${text}`])
	})

	// spec: SELFOLDERS-004.9
	it('says that a retry did not get through and keeps the failed photos listed', async () => {
		const failed = [{ fileId: 10, path: '/a.jpg', reason: 'changed' as const }]
		const fixture = setup(null, { on: tagStatus({ done: 1, failedCount: 1, failed }), tags: { retry: async () => Promise.reject(new Error('offline')) } })
		const { module, wrapper } = await mountView(fixture)

		await module.retryTags()
		await flushPromises()
		expect(fixture.toasts).toEqual(['error: Could not try the failed files again. Try again.'])
		expect(wrapper.find('[data-step-text]').text()).toBe('Tagged 1 photo · 1 failed')
	})
})

describe('a scan and a tag run at once', () => {
	const press = async (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) => {
		buttonIn(wrapper.element as Element, label)!.click()
		await flushPromises()
	}

	// spec: SELFOLDERS-004.18
	it('says in one sentence that a scan another device runs keeps step 1 back, and shows that scan', async () => {
		let scanning = false
		const now = scanStatus({ state: 'paused', done: false, pass: 'match' })
		const fixture = setup(null, { tags: { start: refusal('scan-on') }, calls: { current: async () => (scanning ? now : null) } })
		const { wrapper, module } = await mountView(fixture)
		scanning = true
		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(fixture.toasts).toEqual(['error: The scan has not ended yet. Tag the photos or remove the tags once it has.'])
		expect(module.tagging.status.value).toBe('idle')
		expect(wrapper.find('[data-scan-run]').exists()).toBe(true)
	})

	// spec: SELFOLDERS-004.18
	it('says that a tag run another device started keeps a scan back, and shows that run', async () => {
		let tagging = false
		const fixture = setup(null, { calls: { start: refusal('tag-run-on') }, tags: { current: async () => (tagging ? tagStatus({ state: 'paused' }) : null) } })
		const { wrapper, module } = await mountView(fixture)
		tagging = true
		await press(wrapper, 'Scan again')

		expect(fixture.toasts).toEqual(['error: The tag run has not ended yet. Scan once it has.'])
		expect(module.scan.status.value).toBe('idle')
		expect(wrapper.find('[data-tag-run]').exists()).toBe(true)
	})

	// spec: SELFOLDERS-004.18
	it('moves no photo when a tag run keeps back the scan before step 3', async () => {
		const moved: unknown[] = []
		const fixture = setup(null, { calls: { start: refusal('tag-run-on'), move: async (pictures) => {
			moved.push(pictures)
			return []
		} } })
		const { module } = await mountView(fixture)
		await module.move([])

		expect(moved).toEqual([])
		expect(module.moving.status.value).toBe('idle')
		expect(fixture.toasts).toHaveLength(1)
	})

	// spec: SELFOLDERS-004.18
	it('takes a changed trip back during a tag run another device started, says why and shows that run', async () => {
		let tagging = false
		const fixture = setup(null, { calls: { saveFolder: refusal('tag-run-on') }, tags: { current: async () => (tagging ? tagStatus({ state: 'paused' }) : null) } })
		const { wrapper } = await mountView(fixture)
		expect(wrapper.find('[data-tag-run]').exists()).toBe(false)
		tagging = true
		wrapper.findComponent({ name: 'FolderList' }).vm.$emit('open', 100)
		await flushPromises()
		wrapper.findComponent(FolderDetail).vm.$emit('trip', 'Asia 2009')
		await flushPromises()

		expect(wrapper.text()).toContain('The tag run has not ended yet. Change the tag once it has.')
		expect(wrapper.findComponent(FolderDetail).text()).not.toContain('Asia 2009')
		expect(wrapper.find('[data-tag-run]').exists()).toBe(true)
		expect(buttonIn(wrapper.element as Element, 'Resume')).toBeDefined()
		expect(fixture.toasts).toEqual([])
	})
})
