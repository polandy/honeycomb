// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { ENTRIES, mountApp, openCull, SET, stored } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { CANONICAL_TIME, packetOf } from './logic/xmp/xmp-builders.ts'

const BYTES = serializeXmp(packetOf({ 'xmp:Rating': '1' }), CANONICAL_TIME)

/** The app with writing on and the loupe open on IMG_9, its sidecar endpoints recorded. */
async function openLoupe(props: Record<string, unknown> = {}) {
	const saves: SidecarSaveItem[][] = []
	const lookups: number[][] = []
	const hides: (() => void)[] = []
	const sidecars = {
		lookupSidecars: async (fileIds: readonly number[]) => lookups.push([...fileIds]) && fileIds.map(() => ({ result: 'read' as const, bytes: BYTES, etag: 'e', size: BYTES.length, mtime: 1 })),
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupEmbeddedXmp: async (fileIds: readonly number[]) => fileIds.map(() => ({ result: 'none' as const })),
		saveSidecars: async (items: readonly SidecarSaveItem[]) => {
			saves.push([...items])
			return items.map(() => ({ result: 'saved' as const, fileId: 50, etag: 's', size: 1, mtime: 2 }))
		},
		now: () => CANONICAL_TIME,
	}
	const scheduler = fakeScheduler()
	const onPageHide = (run: () => void) => {
		hides.push(run)
		return () => {}
	}
	const mounted = mountApp({ sidecars, schedule: scheduler.schedule, onPageHide, ...props }, [], { NcDialog: DialogStub, PhotoLoupe: false })
	await flushPromises()
	await openCull(mounted.wrapper, SET, [...ENTRIES, listingEntry(5, '/Trip/A/IMG_9.JPG.xmp')])
	mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
	await flushPromises()
	return { ...mounted, saves, lookups, scheduler, hide: () => hides.forEach((run) => run()) }
}

async function press(key: string, init: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
	await flushPromises()
}

const unsaved = (wrapper: AppWrapper) => wrapper.findComponent(PhotoGrid).props('unsaved')?.baseName ?? null

enableAutoUnmount(afterEach)

describe('App: sidecar writes bundled per picture', () => {
	// spec: XMP-003.25, XMP-003.28
	it('marks the shown picture not saved yet and writes its steps together once the loupe shows the next', async () => {
		const { wrapper, saves } = await openLoupe()

		await press('3')
		await press('4')
		expect(saves).toEqual([])
		expect(unsaved(wrapper)).toBe('IMG_9')

		await press('ArrowRight')
		expect(saves).toHaveLength(1)
		expect(unsaved(wrapper)).toBeNull()
	})

	// spec: XMP-003.26
	it('undoes a written rating by Ctrl+Z and by the toast Undo, and writes the undone rating too', async () => {
		const { wrapper, saves, scheduler } = await openLoupe()
		const toast = () => document.querySelector('[role="status"]:not(.save-state, .loupe-status-line, .loupe-title-row__lookalikes-status)')?.textContent ?? ''

		await press('3')
		expect(toast()).toContain('Rated IMG_9 ★★★')
		scheduler.fire()
		await flushPromises()
		expect(saves).toHaveLength(1)

		await press('z', { ctrlKey: true })
		expect(document.querySelector('.loupe-status-line')?.textContent).toContain('Undid: Rated IMG_9 ★★★')
		scheduler.fire()
		await flushPromises()
		expect(saves).toHaveLength(2)
		expect(unsaved(wrapper)).toBeNull()
	})

	// spec: XMP-003.25
	it('writes the waiting rating when the loupe closes', async () => {
		const { wrapper, saves } = await openLoupe()

		await press('3')
		expect(saves).toEqual([])
		await press('Escape')
		expect(wrapper.findComponent(PhotoGrid).exists()).toBe(true)
		expect(saves).toHaveLength(1)
	})

	// spec: LOUPE-001.27
	it('shows the ring in the loupe while the shown picture waits and not at the next', async () => {
		await openLoupe()
		const ring = () => document.querySelector('.loupe-title-row__unsaved') !== null

		expect(ring()).toBe(false)
		await press('3')
		expect(ring()).toBe(true)

		await press('ArrowRight')
		expect(ring()).toBe(false)
	})

	// spec: XMP-008.21
	it('saves the flag but neither looks up nor writes a sidecar not read yet when the page hides', async () => {
		const { wrapper, saves, lookups, flagSaves, hide } = await openLoupe({ loadSettings: async () => ({ autoAdvance: false }) })
		const readAtOpen = lookups.length

		await press('p')
		expect(unsaved(wrapper)).toBe('IMG_9')
		hide()
		await flushPromises()

		expect(lookups).toHaveLength(readAtOpen)
		expect(saves).toEqual([])
		expect(flagSaves).toHaveLength(1)
		expect(unsaved(wrapper)).toBe('IMG_9')
	})

	// spec: XMP-008.21
	it.each([['has none', [], '/Trip/A/IMG_9.JPG.xmp'], ['has one', ['/Trip/A/IMG_9.JPG.xmp'], 5]])('writes the sidecar of a flag saved on leave at once when the next visit shows a picture that %s', async (_case, sidecarPaths, expected) => {
		const saves: SidecarSaveItem[][] = []
		const scheduler = fakeScheduler()
		const sidecars = {
			lookupSidecars: async (fileIds: readonly number[]) => fileIds.map(() => ({ result: 'read' as const, bytes: BYTES, etag: 'e', size: BYTES.length, mtime: 1 })),
			lookupXmpCache: async () => [],
			saveXmpCache: async () => undefined,
			lookupEmbeddedXmp: async (fileIds: readonly number[]) => fileIds.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items: readonly SidecarSaveItem[]) => {
				saves.push([...items])
				return items.map(() => ({ result: 'saved' as const, fileId: 50, etag: 's', size: 1, mtime: 2 }))
			},
			now: () => CANONICAL_TIME,
		}
		const { wrapper } = mountApp({ sidecars, schedule: scheduler.schedule }, [stored(4, 'rejected')], { NcDialog: DialogStub, PhotoLoupe: false })
		await flushPromises()
		await openCull(wrapper, SET, [...ENTRIES, ...sidecarPaths.map((path) => listingEntry(5, path, { etag: 'e' }))])

		expect(saves.map((items) => items.map((item) => ('path' in item ? item.path : item.fileId)))).toEqual([[expected]])
		expect(unsaved(wrapper)).toBeNull()
	})
})
