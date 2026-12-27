// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagAnswer, FlagItem, FlagSaveOptions } from '../../src/cull/flags-api.ts'
import type { Flag } from '../../src/logic/decision.ts'
import type { HeldFlag } from '../../src/logic/flag-settle.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCullFlags } from '../../src/cull/cull-flags.ts'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { PartialFlagsError } from '../../src/logic/partial-flags-error.ts'
import { KEEPALIVE_QUOTA } from '../../src/logic/request-chunks.ts'
import { RateLimitedError } from '../../src/logic/retry-after.ts'
import { FLAG_FLUSH_TIMEOUT_MS, FLAG_SAVE_TIMEOUT_MS, FlagsStillSavingError, RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { logger } from '../../src/shared/logger.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }))

const SAVED: FlagAnswer = { saved: [], skipped: [] }
const row = (fileId: number) => ({ fileId, ...UNDECIDED, flag: 'picked' as const, rating: 3 })
const notSaved = (...fileIds: number[]) => new Map(fileIds.map((fileId) => [fileId, null]))
const held = (fileId: number, flag: Flag) => ({ fileId, flag, keepRaw: false, updatedAt: 1_800_000_000 })
const TIMED_OUT = new RequestTimeoutError(FLAG_SAVE_TIMEOUT_MS)

/** A save the test answers by hand, in the order the saves were sent. */
function pendingApi() {
	const sent: FlagItem[][] = []
	const keepalive: boolean[] = []
	const orders: FlagSaveOptions['order'][] = []
	const answers: ((answer: FlagAnswer | Error) => void)[] = []
	const save = (items: readonly FlagItem[], options: FlagSaveOptions = {}) => {
		sent.push([...items])
		keepalive.push(options.keepalive ?? false)
		orders.push(options.order)
		return new Promise<FlagAnswer>((resolve, reject) => answers.push((answer) => answer instanceof Error ? reject(answer) : resolve(answer)))
	}
	const looked: number[][] = []
	const found: ((answer: HeldFlag[] | Error) => void)[] = []
	const lookup = (fileIds: readonly number[]) => {
		looked.push([...fileIds])
		return new Promise<HeldFlag[]>((resolve, reject) => found.push((answer) => answer instanceof Error ? reject(answer) : resolve(answer)))
	}
	return { api: { save, lookup, takeOver: vi.fn(async () => SAVED), saveSidecarEtags: vi.fn(async () => SAVED) }, sent, keepalive, orders, answers, looked, found }
}

beforeEach(() => {
	vi.clearAllMocks()
})

describe('useCullFlags', () => {
	// spec: XMP-008.20
	it('sends the waiting flags at once as keepalive when the page hides, and nothing twice', async () => {
		const { api, sent, keepalive, answers } = pendingApi()
		const flags = useCullFlags(api)

		const first = flags.save([row(1)])
		const waiting = flags.save([row(2)])
		flags.hide()
		flags.hide()
		await flushPromises()
		expect(sent).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }], [{ fileId: 2, flag: 'picked', keepRaw: false }], [{ fileId: 1, flag: 'picked', keepRaw: false }]])
		expect(keepalive).toEqual([false, true, true])
		expect(flags.pending.value).toBe(2)

		answers[0]!(SAVED)
		answers[1]!(SAVED)
		answers[2]!(SAVED)
		await expect(first).resolves.toEqual(new Map())
		await expect(waiting).resolves.toEqual(new Map())
		expect(sent).toHaveLength(3)
		expect(flags.pending.value).toBe(0)
	})

	// spec: XMP-008.20
	it('keeps the bodies sent on hiding, with counts and save order, within the keepalive quota and sends the rest later', async () => {
		const { api, sent, keepalive, orders, answers } = pendingApi()
		const flags = useCullFlags(api)
		const rows = Array.from({ length: 1000 }, (_, index) => row(1_000_000 + index))
		const counts = { pictures_decided: 1, pictures_picked: 1 }
		void flags.save([row(1)])
		void flags.save(rows, new Map(rows.map(({ fileId }) => [fileId, counts])))

		flags.hide()
		const bodies = sent.map((items, at) => new TextEncoder().encode(JSON.stringify({ flags: items, order: orders[at] })).length).filter((_, at) => keepalive[at])
		expect(bodies.length).toBeGreaterThan(0)
		const total = bodies.reduce((sum, bytes) => sum + bytes, 0)
		expect(total).toBeLessThanOrEqual(KEEPALIVE_QUOTA)
		expect(total).toBeGreaterThan(KEEPALIVE_QUOTA - 200)

		const flushed = sent.length
		answers.forEach((answer) => answer(SAVED))
		await flushPromises()
		expect(sent.slice(flushed).map(({ length }) => length)).toEqual([1000 - sent.slice(1, flushed).flat().length])
		expect(sent.slice(1).flat()).toEqual(rows.map(({ fileId }) => ({ fileId, flag: 'picked', keepRaw: false, counts })))
	})

	// spec: XMP-008.20
	it('sends a save already in flight again as keepalive when the page hides, so leaving at once loses no decision', async () => {
		const { api, sent, keepalive, answers } = pendingApi()
		const flags = useCullFlags(api)

		const only = flags.save([row(1)])
		flags.hide()
		flags.hide()
		await flushPromises()
		expect(sent).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }], [{ fileId: 1, flag: 'picked', keepRaw: false }]])
		expect(keepalive).toEqual([false, true])

		answers[0]!(SAVED)
		answers[1]!(SAVED)
		await expect(only).resolves.toEqual(new Map())
		expect(flags.pending.value).toBe(0)
	})

	// spec: XMP-008.20
	it('sends a waiting row instead of the older in-flight row of the same file when the page hides', async () => {
		const { api, sent, keepalive } = pendingApi()
		const flags = useCullFlags(api)

		void flags.save([row(1)])
		void flags.save([{ ...row(1), flag: 'rejected' }])
		flags.hide()
		await flushPromises()
		expect(sent.map((items) => items.map(({ flag }) => flag))).toEqual([['picked'], ['rejected']])
		expect(keepalive).toEqual([false, true])
	})

	// spec: XMP-003.38
	it('sends the flag fields of a save only after the save before has answered', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)

		const first = flags.save([row(1)])
		const second = flags.save([row(2)])
		await flushPromises()
		expect(sent).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }]])

		answers[0]!(SAVED)
		await flushPromises()
		answers[1]!(SAVED)

		await expect(first).resolves.toEqual(new Map())
		await expect(second).resolves.toEqual(new Map())
		expect(sent).toHaveLength(2)
	})

	// spec: STATS-001.36
	it('sends each row\'s counts with its item and none with the take-over', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)

		void flags.save([row(1), row(2)], new Map([[1, { pictures_decided: 1, pictures_picked: 1 }]]))
		flags.takeOver([row(3)])
		await flushPromises()
		answers[0]!(SAVED)

		expect(sent).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false, counts: { pictures_decided: 1, pictures_picked: 1 } }, { fileId: 2, flag: 'picked', keepRaw: false }]])
		expect(api.takeOver).toHaveBeenCalledWith([{ fileId: 3, flag: 'picked', keepRaw: false }])
	})

	// spec: DELETE-002.28
	it('flushes once every save sent has answered, failed or not', async () => {
		const { api, answers } = pendingApi()
		const flags = useCullFlags(api)
		let flushed = false
		void flags.save([row(1)])
		void flags.save([row(2)])
		void flags.flush().then(() => (flushed = true))
		await flushPromises()

		answers[0]!(new Error('offline'))
		await flushPromises()
		expect(flushed).toBe(false)
		answers[1]!(SAVED)
		await flushPromises()

		expect(flushed).toBe(true)
		await expect(useCullFlags(api).flush()).resolves.toBeUndefined()
	})

	// spec: DELETE-002.31
	it('fails the flush with FlagsStillSavingError when a save does not answer in time, and the later save still goes out when it does', async () => {
		const { api, sent, answers } = pendingApi()
		let expire = () => {}
		const cancel = vi.fn()
		const delays: number[] = []
		const flags = useCullFlags(api, (run, ms) => {
			expire = run
			delays.push(ms)
			return cancel
		})
		void flags.save([row(1)])
		void flags.save([row(2)])
		const flushed = flags.flush()
		await flushPromises()

		expire()

		await expect(flushed).rejects.toThrow(FlagsStillSavingError)
		expect(delays).toEqual([FLAG_FLUSH_TIMEOUT_MS])
		expect(FLAG_FLUSH_TIMEOUT_MS).toBe(30_000)
		expect(cancel).toHaveBeenCalledOnce()
		expect(sent).toHaveLength(1)
		answers[0]!(SAVED)
		await flushPromises()
		expect(sent).toHaveLength(2)
	})

	// spec: DELETE-002.31
	it('cancels the limit of a flush that finishes in time', async () => {
		const cancel = vi.fn()
		const flags = useCullFlags(pendingApi().api, () => cancel)

		await flags.flush()

		expect(cancel).toHaveBeenCalledOnce()
	})

	// spec: XMP-008.17
	it('answers the ids the server skipped and warns', async () => {
		const { api, answers } = pendingApi()
		const saved = useCullFlags(api).save([row(1), row(2)])
		await flushPromises()

		answers[0]!({ saved: [1], skipped: [{ fileId: 2, reason: 'notPermitted' }] })

		await expect(saved).resolves.toEqual(notSaved(2))
		expect(logger.warn).toHaveBeenCalledWith('The server did not save some flags; they are taken back', expect.anything())
	})

	// spec: XMP-008.17
	it('answers every id when the save fails, logs it and still sends the next save', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)
		const failed = flags.save([row(1), row(2)])
		const next = flags.save([row(3)])
		await flushPromises()

		answers[0]!(new Error('offline'))
		await flushPromises()
		answers[1]!(SAVED)

		await expect(failed).resolves.toEqual(notSaved(1, 2))
		await expect(next).resolves.toEqual(new Map())
		expect(logger.error).toHaveBeenCalledWith('Could not save the flags; they are taken back', expect.anything())
		expect(sent).toHaveLength(2)
	})

	// spec: XMP-008.17
	it('answers only the ids no later save stored when a save fails', async () => {
		const { api, answers } = pendingApi()
		const flags = useCullFlags(api)
		const failed = flags.save([row(1), row(2)])
		const next = flags.save([row(2)])
		await flushPromises()

		answers[0]!(new Error('offline'))
		await flushPromises()
		answers[1]!(SAVED)

		await expect(failed).resolves.toEqual(notSaved(1))
		await expect(next).resolves.toEqual(new Map())
	})

	// spec: XMP-008.17
	it('coalesces the saves queued meanwhile into one, the newest per file, and sums their counts', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)
		void flags.save([row(1)])
		const second = flags.save([{ ...row(2), flag: 'rejected' }], new Map([[2, { pictures_decided: 1, pictures_rejected: 1 }]]))
		const third = flags.save([{ ...row(2), flag: 'unflagged' }], new Map([[2, { pictures_decided: -1, pictures_rejected: -1, pictures_picked: 1 }]]))
		await flushPromises()
		answers[0]!(SAVED)
		await flushPromises()
		answers[1]!(SAVED)

		await Promise.all([second, third])
		expect(sent).toEqual([[{ fileId: 1, flag: 'picked', keepRaw: false }], [{ fileId: 2, flag: 'unflagged', keepRaw: false, counts: { pictures_picked: 1 } }]])
	})

	// spec: DECISIONS-001.51, XMP-008.27
	it('numbers the saves of the page in the order they are sent, and the repeat of the save in flight keeps its number', async () => {
		const { api, sent, orders } = pendingApi()
		const flags = useCullFlags(api, undefined, 'page-a')

		void flags.save([row(1)])
		void flags.save([{ ...row(1), flag: 'rejected' }])
		void flags.save([row(2)])
		flags.hide()
		await flushPromises()

		expect(sent.map((items) => items.map(({ fileId, flag }) => `${fileId}:${flag}`))).toEqual([['1:picked'], ['1:rejected', '2:picked']])
		expect(orders).toEqual([{ session: 'page-a', seq: 1 }, { session: 'page-a', seq: 2 }])
	})

	// spec: DECISIONS-001.51
	it('sends a limited save again with its number, and gives each page its own random session', async () => {
		const { api, orders, answers } = pendingApi()
		const flags = useCullFlags(api, (run) => {
			run()
			return () => {}
		}, 'page-a')
		void flags.save([row(1)])
		await flushPromises()
		answers[0]!(new RateLimitedError(7))
		await flushPromises()
		answers[1]!(SAVED)
		await flushPromises()
		void flags.save([row(2)])
		await flushPromises()

		expect(orders).toEqual([{ session: 'page-a', seq: 1 }, { session: 'page-a', seq: 1 }, { session: 'page-a', seq: 2 }])
		const sessions = [useCullFlags(api), useCullFlags(api)].map((other) => {
			void other.save([row(3)])
			return orders.at(-1)!.session
		})
		expect(sessions[0]).toMatch(/^[0-9a-f]{32}$/)
		expect(sessions[1]).toMatch(/^[0-9a-f]{32}$/)
		expect(sessions[0]).not.toBe(sessions[1])
	})

	// spec: XMP-008.17
	it('waits as a limited save asks and sends it again with the same counts', async () => {
		const { api, sent, answers } = pendingApi()
		const delays: number[] = []
		const flags = useCullFlags(api, (run, ms) => {
			delays.push(ms)
			run()
			return () => {}
		})
		const saved = flags.save([row(1)], new Map([[1, { pictures_decided: 1 }]]))
		await flushPromises()
		answers[0]!(new RateLimitedError(7))
		await flushPromises()
		answers[1]!(SAVED)

		await expect(saved).resolves.toEqual(new Map())
		expect(delays).toEqual([7000])
		expect(sent).toHaveLength(2)
		expect(sent[1]).toEqual(sent[0])
		expect(sent[1]![0]!.counts).toEqual({ pictures_decided: 1 })
	})

	// spec: DECISIONS-001.43
	it('takes back only the rows of the failed and unsent chunks, and those the saved chunks skipped', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)
		const rows = [1, 2, 3, 4].map(row)

		const saved = flags.save(rows)
		await flushPromises()
		const unsent = sent[0]!.slice(2)
		answers[0]!(new PartialFlagsError({ saved: [1], skipped: [{ fileId: 2, reason: 'notPermitted' }] }, unsent, new Error('too large')))

		await expect(saved).resolves.toEqual(notSaved(2, 3, 4))
		expect(logger.error).toHaveBeenCalledWith('Could not save the flags; they are taken back', { error: new Error('too large') })
	})

	// spec: DECISIONS-001.44
	it('counts a timed-out save the server holds as saved, after asking for exactly its rows', async () => {
		const { api, answers, looked, found } = pendingApi()
		const saved = useCullFlags(api).save([row(1), row(2)])
		await flushPromises()

		answers[0]!(TIMED_OUT)
		await flushPromises()
		expect(looked).toEqual([[1, 2]])
		found[0]!([held(2, 'picked'), held(1, 'picked')])

		await expect(saved).resolves.toEqual(new Map())
		expect(logger.error).not.toHaveBeenCalled()
	})

	// spec: DECISIONS-001.44
	it('takes back a timed-out save the server does not hold and answers the state another tab saved', async () => {
		const { api, answers, found } = pendingApi()
		const saved = useCullFlags(api).save([row(1), row(2), row(3)])
		await flushPromises()

		const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined })
		answers[0]!(offline)
		await flushPromises()
		found[0]!([held(1, 'picked'), held(2, 'rejected')])

		await expect(saved).resolves.toEqual(new Map([[2, { flag: 'rejected', keepRaw: false }], [3, null]]))
		expect(logger.error).toHaveBeenCalledWith('Could not save the flags; they are taken back', { error: offline })
	})

	// spec: DECISIONS-001.44
	it('takes back every row when the lookup fails too', async () => {
		const { api, answers, found } = pendingApi()
		const saved = useCullFlags(api).save([row(1), row(2)])
		await flushPromises()

		answers[0]!(TIMED_OUT)
		await flushPromises()
		found[0]!(new RequestTimeoutError(FLAG_SAVE_TIMEOUT_MS))

		await expect(saved).resolves.toEqual(notSaved(1, 2))
		expect(logger.warn).toHaveBeenCalledWith('Could not look up the flags of a save without an answer', { error: new RequestTimeoutError(FLAG_SAVE_TIMEOUT_MS) })
		expect(logger.error).toHaveBeenCalledWith('Could not save the flags; they are taken back', { error: TIMED_OUT })
	})

	// spec: DECISIONS-001.44
	it('asks nothing for a save the server answered with an error', async () => {
		const { api, answers, looked } = pendingApi()
		const saved = useCullFlags(api).save([row(1)])
		await flushPromises()

		answers[0]!(new Error('500'))

		await expect(saved).resolves.toEqual(notSaved(1))
		expect(looked).toEqual([])
	})

	// spec: DECISIONS-001.44
	it('asks only for the rows of the unanswered and unsent chunks and keeps what the saved chunk skipped', async () => {
		const { api, sent, answers, looked, found } = pendingApi()
		const saved = useCullFlags(api).save([1, 2, 3, 4].map(row))
		await flushPromises()

		answers[0]!(new PartialFlagsError({ saved: [1], skipped: [{ fileId: 2, reason: 'notPermitted' }] }, sent[0]!.slice(2), TIMED_OUT))
		await flushPromises()
		expect(looked).toEqual([[3, 4]])
		found[0]!([held(3, 'picked')])

		await expect(saved).resolves.toEqual(notSaved(2, 4))
	})

	// spec: DECISIONS-001.44
	it('answers what the saved chunk skipped when the lookup settles the rest as saved', async () => {
		const { api, sent, answers, found } = pendingApi()
		const saved = useCullFlags(api).save([1, 2, 3].map(row))
		await flushPromises()

		answers[0]!(new PartialFlagsError({ saved: [1], skipped: [{ fileId: 2, reason: 'notPermitted' }] }, sent[0]!.slice(2), TIMED_OUT))
		await flushPromises()
		found[0]!([held(3, 'picked')])

		await expect(saved).resolves.toEqual(notSaved(2))
		expect(logger.warn).toHaveBeenCalledWith('The server did not save some flags; they are taken back', expect.anything())
	})

	// spec: DECISIONS-001.44
	it('sends a later decision on the same photo after the lookup, and it wins', async () => {
		const { api, sent, answers, found } = pendingApi()
		const flags = useCullFlags(api)
		const first = flags.save([row(1)])
		await flushPromises()
		answers[0]!(TIMED_OUT)
		await flushPromises()

		const later = flags.save([{ ...row(1), flag: 'rejected' }])
		await flushPromises()
		expect(sent).toHaveLength(1)
		found[0]!([held(1, 'unflagged')])
		await flushPromises()
		expect(sent[1]).toEqual([{ fileId: 1, flag: 'rejected', keepRaw: false }])
		answers[1]!(SAVED)

		await expect(first).resolves.toEqual(new Map())
		await expect(later).resolves.toEqual(new Map())
	})

	// spec: XMP-003.34
	it('takes the rows over and sends nothing for none', async () => {
		const { api } = pendingApi()
		const flags = useCullFlags(api)

		flags.takeOver([])
		flags.takeOver([row(4)])

		expect(api.takeOver).toHaveBeenCalledOnce()
		expect(api.takeOver).toHaveBeenCalledWith([{ fileId: 4, flag: 'picked', keepRaw: false }])
	})

	// spec: XMP-003.36
	it('warns when the take-over fails', async () => {
		const { api } = pendingApi()
		api.takeOver.mockRejectedValueOnce(new Error('offline'))

		useCullFlags(api).takeOver([row(4)])
		await flushPromises()

		expect(logger.warn).toHaveBeenCalledWith('Could not take the flags over; the photos show what their sidecars state', expect.anything())
	})

	// spec: DECISIONS-001.41
	it('sends a take-over with the ETag of each member\'s sidecar it knows', () => {
		const { api } = pendingApi()
		const flags = useCullFlags(api)

		flags.takeOver([row(4), row(5)], new Map([[4, 'e1']]))

		expect(api.takeOver).toHaveBeenCalledWith([{ fileId: 4, flag: 'picked', keepRaw: false, sidecarEtag: 'e1' }, { fileId: 5, flag: 'picked', keepRaw: false }])
		expect(flags.knownEtags().get(4)).toBe('e1')
	})

	// spec: XMP-003.45, XMP-003.46
	it('records the ETags after the saves before, keeps them for the session and sends nothing for none', async () => {
		const { api, answers } = pendingApi()
		const flags = useCullFlags(api)
		void flags.save([row(1)])
		flags.record([])
		flags.record([{ fileId: 1, sidecarEtag: 'e2' }])
		await flushPromises()
		expect(api.saveSidecarEtags).not.toHaveBeenCalled()

		answers[0]!(SAVED)
		await flushPromises()

		expect(api.saveSidecarEtags).toHaveBeenCalledOnce()
		expect(api.saveSidecarEtags).toHaveBeenCalledWith([{ fileId: 1, sidecarEtag: 'e2' }])
		expect(flags.knownEtags().get(1)).toBe('e2')
		expect(flags.knownEtags().get(2)).toBeUndefined()
	})

	// spec: XMP-003.45
	it('sends an ETag its save recorded again while an older record of the file is still on its way', async () => {
		const { api } = pendingApi()
		const flags = useCullFlags(api)
		let answer = () => {}
		api.saveSidecarEtags.mockReturnValueOnce(new Promise((resolve) => (answer = () => resolve({ saved: [1], skipped: [] }))))

		flags.record([{ fileId: 1, sidecarEtag: 'e2' }])
		flags.record([{ fileId: 1, sidecarEtag: 'e3', recorded: true }])
		await flushPromises()
		answer()
		await flushPromises()
		flags.record([{ fileId: 1, sidecarEtag: 'e4', recorded: true }])
		await flushPromises()

		expect(api.saveSidecarEtags.mock.calls.map((call: unknown[]) => call[0])).toEqual([[{ fileId: 1, sidecarEtag: 'e2' }], [{ fileId: 1, sidecarEtag: 'e3' }]])
	})

	// spec: XMP-003.45
	it('logs an ETag record that fails or skips and still sends the next save', async () => {
		const { api, sent, answers } = pendingApi()
		const flags = useCullFlags(api)
		api.saveSidecarEtags.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ saved: [], skipped: [{ fileId: 2, reason: 'missing' }] })

		flags.record([{ fileId: 1, sidecarEtag: 'e2' }])
		flags.record([{ fileId: 2, sidecarEtag: 'e3' }])
		const next = flags.save([row(3)])
		await flushPromises()
		answers[0]!(SAVED)

		await expect(next).resolves.toEqual(new Map())
		expect(sent).toHaveLength(1)
		expect(logger.warn).toHaveBeenCalledWith('Could not record the sidecar ETags; the next visit compares the old ones', expect.anything())
		expect(logger.warn).toHaveBeenCalledWith('The server did not record some sidecar ETags', expect.anything())
	})

	// spec: XMP-008.19
	it('counts the flag rows waiting or sent and the ETags not yet recorded, back to 0 after a save, a failure and a failed record', async () => {
		const { api, answers } = pendingApi()
		const flags = useCullFlags(api)
		let record = (_failure: Error) => {}
		api.saveSidecarEtags.mockReturnValueOnce(new Promise((_, reject) => (record = reject)))

		void flags.save([row(1), row(2)])
		void flags.save([row(1)])
		flags.record([{ fileId: 1, sidecarEtag: 'e2' }])
		expect(flags.pending.value).toBe(4)

		answers[0]!(SAVED)
		await flushPromises()
		expect(flags.pending.value).toBe(2)
		answers[1]!(new Error('500'))
		await flushPromises()
		expect(flags.pending.value).toBe(1)
		record(new Error('offline'))
		await flushPromises()

		expect(flags.pending.value).toBe(0)
	})

	// spec: XMP-008.22
	it('counts only the flag rows waiting or sent as decisions saving, not the ETags a visit records', async () => {
		const { api, answers } = pendingApi()
		const flags = useCullFlags(api)
		api.saveSidecarEtags.mockReturnValueOnce(new Promise(() => undefined))

		flags.record([{ fileId: 1, sidecarEtag: 'e2' }])
		expect(flags.saving.value).toBe(0)
		expect(flags.pending.value).toBe(1)

		void flags.save([row(2)])
		expect(flags.saving.value).toBe(1)
		answers[0]!(SAVED)
		await flushPromises()
		expect(flags.saving.value).toBe(0)
	})
})
