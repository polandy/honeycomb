// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { provideEditContext, useEditContext } from '../../../src/edit/edit-context.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { editStep } from '../../../src/logic/undo.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, failureOf, pairOf, photo, writeOf } from './edit-fakes.ts'

/** The context as App provides it, over a sidecar sync that answers as told and records what it is asked. */
function provided({ failing = () => [] as SidecarFailure[] | Promise<SidecarFailure[]> } = {}) {
	const writes: (readonly [string, EditWrite])[][] = []
	const reads: unknown[][] = []
	const errors: { message: string, action: ToastAction | null }[] = []
	const flushed: string[] = []
	const turned: [string, number][] = []
	let context: ReturnType<typeof provideEditContext> | undefined
	let below: ReturnType<typeof useEditContext> = null
	const Child = defineComponent({ setup() {
		below = useEditContext()
		return () => null
	} })
	mount(defineComponent({ setup() {
		context = provideEditContext({
			sync: {
				rows: ref(new Map()),
				current: (picture) => picture,
				writeEdit: async (pictures: readonly Picture<ListingEntry>[], editOf: (picture: Picture<ListingEntry>) => EditWrite) => {
					writes.push(pictures.map((picture) => [picture.baseName, editOf(picture)]))
					const failed = await failing()
					return { written: pictures.length - failed.length, failed }
				},
				readEdit: async (picture, size, source, orientation) => {
					reads.push([picture.baseName, size, source, orientation])
					return { read: { settings: exposed(0.5), foreign: ['crs:Look'], invalid: [] } }
				},
			},
			toast: { show: () => () => undefined, showError: (message: string, action: ToastAction | null = null) => {
				errors.push({ message, action })
				return () => undefined
			} },
			imageUrl: (fileId, size) => `/${fileId}/${size}`,
			loads: createLoadQueue(async () => undefined, 1),
			turnOf: () => ({ css: '', swapsAxes: false }),
			setOrientation: async (picture, orientation) => void turned.push([picture.baseName, orientation]),
			flushWrites: async () => void flushed.push('app'),
			viewState: { loadViewState: async () => ({}), saveViewState: async () => undefined },
			listFolders: async () => [],
			listEntries: async () => ({ entries: [] }) as never,
			reloadFolder: () => undefined,
			jobs: { register: () => undefined },
		})
		return () => h(Child)
	} }))
	return { context: context!, below: () => below, writes, reads, errors, turned }
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

describe('the edit context of the app', () => {
	it('is known below the app and nowhere else', () => {
		const { context, below } = provided()

		expect(below()).toBe(context)
		let outside: unknown = 'not asked'
		mount(defineComponent({ setup() {
			outside = useEditContext()
			return () => null
		} }))
		expect(outside).toBeNull()
	})

	// spec: XMP-001.40
	it('reads an edit with the stored size and the orientation the photo is shown in', async () => {
		const { context, reads } = provided()
		const picture = photo(1, { width: 6000, height: 4000, orientation: 6 })

		const answer = await context.read(picture)

		expect(reads).toEqual([['IMG_1', { width: 6000, height: 4000 }, { kind: 'rendered' }, 6]])
		expect(answer).toEqual({ edit: { settings: exposed(0.5), size: { width: 6000, height: 4000 }, source: { kind: 'rendered' }, orientation: 6 }, foreign: ['crs:Look'] })
		await context.edits.load(picture)
		expect(context.edits.foreignOf(picture)).toEqual(['crs:Look'])
	})

	it('counts a running write as pending and lets a flush wait for it', async () => {
		const answer = deferred<SidecarFailure[]>()
		const { context } = provided({ failing: () => answer.promise })
		const order: string[] = []

		const writing = context.write([{ picture: photo(1), edit: writeOf(exposed(1)) }]).then(() => order.push('written'))
		const flushing = context.flush().then(() => order.push('flushed'))
		expect(context.pending.value).toBe(1)
		answer.resolve([])
		await Promise.all([writing, flushing])

		expect(order).toEqual(['written', 'flushed'])
		expect(context.pending.value).toBe(0)
	})
})

describe('a browser that cannot show edits', () => {
	// spec: EDIT-007.11
	it('is said once per page, however many photos it concerns', () => {
		const { context, errors } = provided()

		context.sayNotShown()
		context.sayNotShown()

		expect(errors.map(({ message }) => message)).toEqual(['Edits cannot be shown on this device.'])
	})
})

describe('undo and redo of a saved edit', () => {
	// spec: EDIT-004.13
	it('write the earlier and the later edit again and show each at once', async () => {
		const picture = pairOf(1)
		const { context, writes, errors } = provided()
		const [before, after] = [writeOf(null), writeOf(exposed(1))]
		context.edits.put(picture, after)
		const step = editStep([{ picture, before, after }])

		context.effect(step, true)
		expect(context.edits.editOf(picture)).toBeNull()
		await flushPromises()
		context.effect(step, false)
		expect(context.edits.editOf(picture)).toEqual(after)
		await flushPromises()

		expect(writes).toEqual([[['IMG_1', before]], [['IMG_1', after]]])
		expect(errors).toEqual([])
	})

	// spec: EDIT-001.12, EDIT-004.13
	it('turn the photo with an edit that turned it, and leave the turn alone for one that did not', async () => {
		const picture = pairOf(1)
		const { context, turned } = provided()

		context.effect(editStep([{ picture, before: writeOf(null), after: writeOf(exposed(1)) }]), true)
		await flushPromises()
		expect(turned).toEqual([])

		const step = editStep([{ picture, before: writeOf(null, 1), after: writeOf(null, 6) }])
		context.effect(step, true)
		await flushPromises()
		context.effect(step, false)
		await flushPromises()
		expect(turned).toEqual([['IMG_1', 1], ['IMG_1', 6]])
	})

	// spec: EDIT-004.13
	it('show the saved edit again when the write failed, say why and offer Try again', async () => {
		const picture = photo(1)
		let failed = [failureOf(picture, 'locked')]
		const { context, writes, errors } = provided({ failing: () => failed })
		const [before, after] = [writeOf(exposed(0.5)), writeOf(exposed(1))]
		context.edits.put(picture, after)
		context.edits.keep(picture, after)

		context.effect(editStep([{ picture, before, after }]), true)
		await flushPromises()

		expect(context.edits.editOf(picture)).toEqual(after)
		expect(errors.map(({ message, action }) => [message, action?.label])).toEqual([['Could not save the edit. The sidecar is locked (another process is writing to it)', 'Try again']])

		failed = []
		errors[0]!.action!.run()
		await flushPromises()
		expect(writes).toHaveLength(2)
		expect(context.edits.editOf(picture)).toEqual(before)
	})

	it('keep what a later redo shows when only the undo before it failed', async () => {
		const picture = photo(1)
		const first = deferred<SidecarFailure[]>()
		const answers = [first.promise, Promise.resolve([])]
		const { context } = provided({ failing: () => answers.shift()! })
		const [before, after] = [writeOf(exposed(0.5)), writeOf(exposed(1))]
		context.edits.put(picture, after)
		context.edits.keep(picture, after)
		const step = editStep([{ picture, before, after }])

		context.effect(step, true)
		context.effect(step, false)
		first.resolve([failureOf(picture, 'locked')])
		await flushPromises()

		expect(context.edits.editOf(picture)).toEqual(after)
	})
})

describe('leaving the open edit', () => {
	// spec: EDIT-004.11
	it('finishes the edit that is open, and has nothing to finish without one', async () => {
		const { context } = provided()
		expect(context.finishOpen()).toBeNull()

		context.open.value = { finish: async () => false }

		expect(await context.finishOpen()).toBe(false)
	})
})
