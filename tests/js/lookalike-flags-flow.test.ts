// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagState, HeldFlag } from '../../src/logic/flag-settle.ts'
import type { GroupFlagItem } from '../../src/logic/lookalike-flags.ts'
import type { LookalikeFlagsContext } from '../../src/loupe/use-lookalike-flags.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { FLAGS_PHASE, useLookalikeFlags } from '../../src/loupe/use-lookalike-flags.ts'

const target = (fileId: number, locked = false) => ({ fileId, name: `IMG_${fileId}.JPG`, members: [fileId, fileId + 1], locked })
const A = target(10)
const B = target(20)
const LOCKED = target(30, true)
const HELD = target(40)

/** A promise with its ends in the test's hands. */
function deferred<T>() {
	let resolve: (value: T) => void = () => undefined
	let reject: (error: unknown) => void = () => undefined
	const promise = new Promise<T>((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}

/** A context whose server answers as the test says, recording every call. */
function fakeContext(rows: HeldFlag[] = [], answer: (items: readonly GroupFlagItem[]) => Promise<{ saved: number[], skipped: { fileId: number, reason: string }[] }> = async (items) => ({ saved: items.map((item) => item.fileId), skipped: [] })) {
	const calls: unknown[][] = []
	const context: LookalikeFlagsContext = {
		lookup: async (fileIds) => {
			calls.push(['lookup', fileIds])
			return rows
		},
		save: (items) => {
			calls.push(['save', items])
			return answer(items).then(({ skipped }) => ({ failed: [], skipped: skipped.map((item) => item.fileId) }), () => ({ failed: items.map((item) => item.fileId), skipped: [] }))
		},
		held: (fileId) => (fileId === HELD.fileId ? { flag: 'picked', keepRaw: true } : null),
		show: (changes) => void calls.push(['show', changes.map(({ members, state, instead }) => (instead === undefined ? [members, state.flag] : [members, state.flag, instead.flag]))]),
		toast: (message, action) => void calls.push(['toast', message, action?.label ?? null]),
		toastError: (message, action) => void calls.push(['toastError', message, action?.label ?? null]),
	}
	return { context, calls, undoOf: () => calls.findLast((call) => call[0] === 'toast' || call[0] === 'toastError') }
}

/** The open cull's state of the one picture shown to it, put back only while it still shows the one named. */
function heldState() {
	let state: FlagState = { flag: 'unflagged', keepRaw: false }
	const show: LookalikeFlagsContext['show'] = (shown) => shown.forEach((next) => {
		if (next.instead === undefined || next.instead.flag === state.flag) {
			state = next.state
		}
	})
	return { show, state: () => state }
}

const flagsOf = (flags: ReturnType<typeof useLookalikeFlags>, ...targets: (typeof A)[]) => targets.map((each) => flags.stateOf(each).flag)

describe('useLookalikeFlags', () => {
	// spec: LOUPE-005.18
	it('reads the flags of the pictures the cull does not hold, the cull\'s state for the one it holds', async () => {
		const { context, calls } = fakeContext([{ fileId: 21, flag: 'rejected', keepRaw: false, updatedAt: 3 }])
		const flags = useLookalikeFlags(context)

		expect(flags.phase.value).toBe(FLAGS_PHASE.READING)
		await flags.read([A, B, HELD])

		expect(calls).toEqual([['lookup', [10, 11, 20, 21]]])
		expect(flags.phase.value).toBe(FLAGS_PHASE.READY)
		expect(flagsOf(flags, A, B, HELD)).toEqual(['unflagged', 'rejected', 'picked'])
	})

	// spec: LOUPE-005.18
	it('says the flags could not be read, and drops an older read', async () => {
		const failing = fakeContext()
		const flags = useLookalikeFlags({ ...failing.context, lookup: async () => Promise.reject(new Error('offline')) })
		await flags.read([A])
		expect(flags.phase.value).toBe(FLAGS_PHASE.FAILED)

		const slow = deferred<HeldFlag[]>()
		const { context } = fakeContext()
		const later = useLookalikeFlags({ ...context, lookup: async (fileIds) => (fileIds[0] === A.fileId ? slow.promise : []) })
		const first = later.read([A])
		await later.read([B])
		slow.resolve([{ fileId: 10, flag: 'rejected', keepRaw: false, updatedAt: 1 }])
		await first
		expect(later.phase.value).toBe(FLAGS_PHASE.READY)
		expect(flagsOf(later, A)).toEqual(['unflagged'])
	})

	// spec: LOUPE-005.13
	it('saves a flag and shows it at once, in the cull too', async () => {
		const save = deferred<{ saved: number[], skipped: [] }>()
		const { context, calls } = fakeContext([], async () => save.promise)
		const flags = useLookalikeFlags(context)
		await flags.read([A])

		const done = flags.flag(A, 'rejected')
		expect(flagsOf(flags, A)).toEqual(['rejected'])
		expect(calls.at(-2)).toEqual(['show', [[[10, 11], 'rejected']]])
		save.resolve({ saved: [10, 11], skipped: [] })
		await done

		expect(calls.slice(1)).toEqual([
			['show', [[[10, 11], 'rejected']]],
			['save', [{ fileId: 10, flag: 'rejected', keepRaw: false, counts: { pictures_decided: 1, pictures_rejected: 1 } }, { fileId: 11, flag: 'rejected', keepRaw: false }]],
			['toast', 'Rejected IMG_10.JPG', 'Undo'],
		])

		await flags.flag(A, 'unflagged')
		expect(flagsOf(flags, A)).toEqual(['unflagged'])
		const saves = calls.filter((call) => call[0] === 'save').length
		await flags.flag(A, 'unflagged')
		expect(calls.filter((call) => call[0] === 'save')).toHaveLength(saves)
	})

	// spec: LOUPE-005.14, LOUPE-005.16
	it('picks one and rejects the rest in one save, leaving the locked one', async () => {
		const { context, calls } = fakeContext()
		const flags = useLookalikeFlags(context)
		await flags.read([A, B, LOCKED])

		await flags.pickRest(B, [A, LOCKED])
		expect(flagsOf(flags, A, B, LOCKED)).toEqual(['rejected', 'picked', 'unflagged'])
		expect(calls.filter((call) => call[0] === 'save')).toHaveLength(1)
		expect(calls.at(-1)).toEqual(['toast', 'Picked IMG_20.JPG, rejected 1', 'Undo'])

		await flags.flag(LOCKED, 'rejected')
		await flags.pickRest(LOCKED, [A])
		expect(calls.filter((call) => call[0] === 'save')).toHaveLength(1)
	})

	// spec: LOUPE-005.15
	it('takes back the latest step once, saving the states from before', async () => {
		const { context, calls } = fakeContext()
		const flags = useLookalikeFlags(context)
		await flags.read([A, B])
		await flags.pickRest(B, [A])

		await flags.undo()
		expect(flagsOf(flags, A, B)).toEqual(['unflagged', 'unflagged'])
		expect(calls.at(-2)).toEqual(['save', [
			{ fileId: 20, flag: 'unflagged', keepRaw: false, counts: { pictures_decided: -1, pictures_picked: -1 } },
			{ fileId: 21, flag: 'unflagged', keepRaw: false },
			{ fileId: 10, flag: 'unflagged', keepRaw: false, counts: { pictures_decided: -1, pictures_rejected: -1 } },
			{ fileId: 11, flag: 'unflagged', keepRaw: false },
		]])
		expect(calls.at(-3)).toEqual(['show', [[[20, 21], 'unflagged'], [[10, 11], 'unflagged']]])
		expect(calls.at(-1)).toEqual(['toast', 'Undone: Picked IMG_20.JPG, rejected 1', null])

		const before = calls.length
		await flags.undo()
		expect(calls).toHaveLength(before)
	})

	// spec: LOUPE-005.17
	it('puts the cards back with an error toast when the save fails', async () => {
		const { context, calls } = fakeContext([], async () => Promise.reject(new Error('500')))
		const flags = useLookalikeFlags(context)
		await flags.read([A, B])

		await flags.pickRest(B, [A])

		expect(flagsOf(flags, A, B)).toEqual(['unflagged', 'unflagged'])
		expect(calls.at(-1)).toEqual(['toastError', 'Could not save the flags. They were put back.', null])
		expect(calls.at(-2)).toEqual(['show', [[[20, 21], 'unflagged', 'picked'], [[10, 11], 'unflagged', 'rejected']]])
		const before = calls.length
		await flags.undo()
		expect(calls).toHaveLength(before)
	})

	// spec: LOUPE-005.17
	it('puts back a picture the server skips and keeps the rest as the step to undo', async () => {
		const { context, calls } = fakeContext([], async (items) => ({ saved: items.filter((item) => item.fileId < 20).map((item) => item.fileId), skipped: [{ fileId: 20, reason: 'notPermitted' }, { fileId: 21, reason: 'notPermitted' }] }))
		const flags = useLookalikeFlags(context)
		await flags.read([A, B])

		await flags.pickRest(B, [A])
		expect(flagsOf(flags, A, B)).toEqual(['rejected', 'unflagged'])
		expect(calls.at(-2)).toEqual(['show', [[[20, 21], 'unflagged', 'picked']]])
		expect(calls.at(-1)).toEqual(['toastError', '1 photo could not be flagged and was put back.', 'Undo'])

		await flags.undo()
		expect(flagsOf(flags, A, B)).toEqual(['unflagged', 'unflagged'])
		expect(calls.at(-1)).toEqual(['toast', 'Undone: Rejected IMG_10.JPG', null])
	})

	// spec: LOUPE-005.17
	it('puts back a step the server skips whole', async () => {
		const { context, calls } = fakeContext([], async (items) => ({ saved: [], skipped: items.map((item) => ({ fileId: item.fileId, reason: 'notPermitted' })) }))
		const flags = useLookalikeFlags(context)
		await flags.read([A])

		await flags.flag(A, 'rejected')
		expect(flagsOf(flags, A)).toEqual(['unflagged'])
		expect(calls.at(-1)).toEqual(['toastError', '1 photo could not be flagged and was put back.', null])
	})

	// spec: LOUPE-005.15, LOUPE-005.17
	it('keeps the previous step to undo when a new step fails', async () => {
		let failing = false
		const { context, calls } = fakeContext([], async (items) => (failing ? Promise.reject(new Error('500')) : { saved: items.map((item) => item.fileId), skipped: [] }))
		const flags = useLookalikeFlags(context)
		await flags.read([A, B])
		await flags.flag(A, 'rejected')
		failing = true
		await flags.flag(B, 'rejected')
		failing = false

		await flags.undo()

		expect(flagsOf(flags, A, B)).toEqual(['unflagged', 'unflagged'])
		expect(calls.at(-1)).toEqual(['toast', 'Undone: Rejected IMG_10.JPG', null])
	})

	// spec: LOUPE-005.15, LOUPE-005.17
	it('leaves the cards as they are when the undo fails', async () => {
		let failing = false
		const { context, calls } = fakeContext([], async (items) => (failing ? Promise.reject(new Error('500')) : { saved: items.map((item) => item.fileId), skipped: [] }))
		const flags = useLookalikeFlags(context)
		await flags.read([A])
		await flags.flag(A, 'rejected')
		failing = true

		await flags.undo()

		expect(flagsOf(flags, A)).toEqual(['rejected'])
		expect(calls.at(-1)).toEqual(['toastError', 'Could not save the flags. They were put back.', null])
	})

	// spec: XMP-008.27
	it('hands every step and its undo to the save at once, while the first is unanswered', async () => {
		const first = deferred<{ saved: number[], skipped: [] }>()
		const { context, calls } = fakeContext([], async () => first.promise)
		const flags = useLookalikeFlags(context)
		await flags.read([A, B])

		void flags.flag(A, 'rejected')
		void flags.flag(B, 'picked')
		void flags.undo()

		const sent = calls.filter((call) => call[0] === 'save').map((call) => (call[1] as GroupFlagItem[]).map(({ fileId, flag }) => [fileId, flag]))
		expect(sent).toEqual([[[10, 'rejected'], [11, 'rejected']], [[20, 'picked'], [21, 'picked']], [[20, 'unflagged'], [21, 'unflagged']]])
		expect(flagsOf(flags, A, B)).toEqual(['rejected', 'unflagged'])

		first.resolve({ saved: [], skipped: [] })
		await flags.settled()
		expect(calls.filter((call) => call[0] === 'toast').map((call) => call[1])).toEqual(['Rejected IMG_10.JPG', 'Undone: Picked IMG_20.JPG'])
	})

	// spec: LOUPE-005.17
	it('puts two failed steps on one card back to its first state, answered newest first', async () => {
		const answers = [deferred<never>(), deferred<never>()]
		let sent = 0
		const { context } = fakeContext([], async () => answers[sent++]!.promise)
		const flags = useLookalikeFlags(context)
		await flags.read([A])
		void flags.flag(A, 'rejected')
		void flags.flag(A, 'picked')

		await flushPromises()
		answers[1]!.reject(new Error('500'))
		answers[0]!.reject(new Error('500'))
		await flags.settled()

		expect(flagsOf(flags, A)).toEqual(['unflagged'])
	})

	// spec: LOUPE-005.17
	it.each([
		['its undo', (flags: ReturnType<typeof useLookalikeFlags>) => flags.undo()],
		['a pick', (flags: ReturnType<typeof useLookalikeFlags>) => flags.flag(A, 'picked')],
	])('puts a skipped reject and %s after it back to the first state, answered in order', async (_name, second) => {
		const answers = [deferred<{ saved: number[], skipped: { fileId: number, reason: string }[] }>(), deferred<{ saved: number[], skipped: { fileId: number, reason: string }[] }>()]
		const skipped = { saved: [], skipped: [{ fileId: 10, reason: 'notPermitted' }, { fileId: 11, reason: 'notPermitted' }] }
		let sent = 0
		const { context } = fakeContext([], async () => answers[sent++]!.promise)
		const cull = heldState()
		const flags = useLookalikeFlags({ ...context, show: cull.show })
		await flags.read([A])
		void flags.flag(A, 'rejected')
		void second(flags)

		answers[0]!.resolve(skipped)
		await flushPromises()
		answers[1]!.resolve(skipped)
		await flags.settled()

		expect(flagsOf(flags, A)).toEqual(['unflagged'])
		expect(cull.state().flag).toBe('unflagged')
	})

	// spec: LOUPE-005.17
	it('goes back to a saved reject when the undo queued behind it is skipped', async () => {
		let sent = 0
		const { context } = fakeContext([], async (items) => (sent++ === 0 ? { saved: items.map(({ fileId }) => fileId), skipped: [] } : { saved: [], skipped: items.map(({ fileId }) => ({ fileId, reason: 'notPermitted' })) }))
		const cull = heldState()
		const flags = useLookalikeFlags({ ...context, show: cull.show })
		await flags.read([A])

		void flags.flag(A, 'rejected')
		void flags.undo()
		await flags.settled()

		expect(flagsOf(flags, A)).toEqual(['rejected'])
		expect(cull.state().flag).toBe('rejected')
	})

	// spec: LOUPE-005.17
	it('leaves a card a later step changed when an earlier step fails', async () => {
		const answers = [deferred<{ saved: number[], skipped: [] }>(), deferred<{ saved: number[], skipped: [] }>()]
		let sent = 0
		const { context } = fakeContext([], async () => answers[sent++]!.promise)
		const flags = useLookalikeFlags(context)
		await flags.read([A])
		void flags.flag(A, 'rejected')
		void flags.flag(A, 'picked')

		answers[0]!.reject(new Error('500'))
		answers[1]!.resolve({ saved: [10, 11], skipped: [] })
		await flags.settled()

		expect(flagsOf(flags, A)).toEqual(['picked'])
	})

	// spec: LOUPE-005.15
	it('undoes from the toast\'s button', async () => {
		const actions: (() => void)[] = []
		const { context } = fakeContext()
		const flags = useLookalikeFlags({ ...context, toast: (_message, action) => void (action !== null && actions.push(action.run)) })
		await flags.read([A])
		await flags.flag(A, 'picked')

		actions[0]!()
		await flags.settled()

		expect(flagsOf(flags, A)).toEqual(['unflagged'])
	})
})
