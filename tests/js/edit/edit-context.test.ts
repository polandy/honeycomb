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
import { takeBack } from '../../../src/edit/take-back.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { editStep } from '../../../src/logic/undo.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, failureOf, NO_CHANGE, pairOf, photo, SIZE, writeOf } from './edit-fakes.ts'
import { bytesOf, server } from './sidecar-server.ts'

/** What a write of the fake did to a sidecar. */
const TRACE = { path: '/P/IMG_1.xmp', before: null, after: bytesOf('1.00') }

/** The context as App provides it, over a sidecar sync that answers as told and records what it is asked. */
function provided({ failing = () => [] as SidecarFailure[] | Promise<SidecarFailure[]>, sync }: { failing?: () => SidecarFailure[] | Promise<SidecarFailure[]>, sync?: Parameters<typeof provideEditContext>[0]['sync'] } = {}) {
	const writes: (readonly [string, EditWrite])[][] = []
	const reads: unknown[][] = []
	const held = new Map<Picture<ListingEntry>, EditWrite['settings']>()
	const errors: { message: string, action: ToastAction | null }[] = []
	const flushed: string[] = []
	const turned: [string, number, boolean?][] = []
	let context: ReturnType<typeof provideEditContext> | undefined
	let below: ReturnType<typeof useEditContext> = null
	const Child = defineComponent({ setup() {
		below = useEditContext()
		return () => null
	} })
	mount(defineComponent({ setup() {
		context = provideEditContext({
			sync: sync ?? {
				rows: ref(new Map()),
				current: (picture) => picture,
				writeEdit: async (pictures: readonly Picture<ListingEntry>[], editOf: (picture: Picture<ListingEntry>) => EditWrite) => {
					writes.push(pictures.map((picture) => [picture.baseName, editOf(picture)]))
					const failed = await failing()
					if (failed.length === 0) {
						pictures.forEach((picture) => held.set(picture, editOf(picture).settings))
					}
					return { written: pictures.length - failed.length, failed, traces: new Map(pictures.map((picture) => [picture, failed.length === 0 ? [TRACE] : []])) }
				},
				readEdit: async (picture, size, source, orientation) => {
					reads.push([picture.baseName, size, source, orientation])
					return { read: { settings: held.has(picture) ? held.get(picture) ?? NO_CHANGE : exposed(0.5), foreign: ['crs:Look'], invalid: [] } }
				},
			},
			toast: { show: () => () => undefined, showError: (message: string, action: ToastAction | null = null) => {
				errors.push({ message, action })
				return () => undefined
			} },
			imageUrl: (fileId, size) => `/${fileId}/${size}`,
			loads: createLoadQueue(async () => undefined, 1),
			turnOf: () => ({ css: '', swapsAxes: false }),
			setOrientation: async (picture, orientation, asRead) => void turned.push([picture.baseName, orientation, ...(asRead === true ? [asRead] : [])] as [string, number, boolean?]),
			flushWrites: async () => void flushed.push('app'),
			viewState: { loadViewState: async () => ({}), saveViewState: async () => undefined },
			listFolders: async () => [],
			pairing: () => DEFAULT_PAIRING_SETTINGS,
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
	it('says an error of its dialogs in the toast that stays, with the action', () => {
		const { context, errors } = provided()
		const action = { label: 'Try again', run: () => undefined }
		context.sayError('Nothing was exported.', action)

		expect(errors).toEqual([{ message: 'Nothing was exported.', action }])
	})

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
		expect(errors.map(({ message, action }) => [message, action?.label])).toEqual([['Could not undo the edit in IMG_1.JPG.xmp. The sidecar is locked (another process is writing to it)', 'Try again']])

		failed = []
		errors[0]!.action!.run()
		await flushPromises()
		expect(writes).toHaveLength(2)
		expect(context.edits.editOf(picture)).toEqual({ ...before, foreign: ['crs:Look'] })
	})

	it('keep what a later redo shows when only the undo before it failed', async () => {
		const picture = photo(1)
		const first = deferred<SidecarFailure[]>()
		const answers = [Promise.resolve([]), first.promise]
		const { context, writes } = provided({ failing: () => answers.shift()! })
		const [before, after] = [writeOf(exposed(0.5)), writeOf(exposed(1))]
		await context.write([{ picture, edit: after }])
		context.edits.put(picture, after)
		context.edits.keep(picture, after)
		const step = editStep([{ picture, before, after }])

		context.effect(step, true)
		context.effect(step, false)
		first.resolve([failureOf(picture, 'locked')])
		await flushPromises()

		expect(writes).toHaveLength(2)
		expect(context.edits.editOf(picture)).toEqual({ ...after, foreign: ['crs:Look'] })
	})

	// spec: EDIT-004.13
	it('counts an undo as pending from the start, and writes a redo only after it', async () => {
		const picture = photo(1)
		const first = deferred<SidecarFailure[]>()
		const answers = [first.promise, Promise.resolve([])]
		const { context, writes } = provided({ failing: () => answers.shift()! })
		const step = editStep([{ picture, before: writeOf(null), after: writeOf(exposed(1)) }])

		context.effect(step, true)
		context.effect(step, false)
		expect(context.pending.value).toBe(2)
		await flushPromises()
		expect(context.pending.value).toBe(2)
		expect(writes).toEqual([[['IMG_1', step.changes[0]!.before]]])
		first.resolve([])
		await context.flush()

		expect(writes).toHaveLength(2)
		expect(context.pending.value).toBe(0)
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

describe('the undo of a paste through the app\'s context', () => {
	// spec: EDIT-006.12
	it('turns a photo back under the same rule as its edit', async () => {
		const { context, turned } = provided()

		await context.write([{ picture: photo(1), edit: writeOf(exposed(1), 6), orientation: 6 }], true)

		expect(turned).toEqual([['IMG_1', 6, true]])
	})

	// spec: EDIT-006.12
	it('does not merge over an edit saved elsewhere as the save arrives', async () => {
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const picture = photo(1, SIZE)
		const at = server([101])
		const change = { picture, before: writeOf(exposed(0)), after: writeOf(exposed(1)) }
		await at.sync.writeEdit([picture], () => change.after)
		const { context } = provided({ sync: at.sync })
		at.beforeNextSave(() => at.put(101, bytesOf('+2.00')))

		const answer = await takeBack([change], { context, onAnswer: () => undefined, isStopped: () => false })

		expect(answer.skipped).toEqual([{ picture, reason: 'changed' }])
		expect(at.property(101, 'crs:Exposure2012')).toBe('+2.00')
	})
})
