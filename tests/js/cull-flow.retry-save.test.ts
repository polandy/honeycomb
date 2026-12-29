// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailureReason } from '../../src/logic/sidecar-sync.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/shared/logger.ts'
import { ENTRIES, SET } from './app-cull.ts'
import { cullWith } from './cull-sidecars-fake.ts'

beforeEach(() => {
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})
afterEach(() => vi.restoreAllMocks())

/** An open cull whose flag saves fail until `mend` is called. */
async function failingFlags() {
	const opened = cullWith()
	await opened.open(SET, ENTRIES)
	await flushPromises()
	const save = opened.flags.api.save
	opened.flags.api.save = async () => {
		throw new Error('500')
	}
	const mend = () => {
		opened.flags.api.save = save
		opened.flags.saves.length = 0
	}
	return { ...opened, mend }
}

/** The file id and flag of every row saved. */
const saved = (saves: readonly (readonly { fileId: unknown, flag: string }[])[]) => saves.flat().map(({ fileId, flag }) => [fileId, flag])

describe('useCull: Try again on the last change not saved', () => {
	// spec: BROWSE-003.32
	it('offers nothing while everything is saved', async () => {
		const { cull, open, picture } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()

		expect(cull.retrySave.value).toBeNull()
	})

	// spec: BROWSE-003.32
	it('saves the taken back flag once for a double tap', async () => {
		const { cull, flags, picture, mend } = await failingFlags()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()
		mend()

		const retry = cull.retrySave.value!
		retry()
		retry()
		await flushPromises()

		expect(saved(flags.saves)).toEqual([[4, 'picked']])
		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('picked')
		expect(cull.writesNotSaved.value).toBe(false)
		expect(cull.retrySave.value).toBeNull()
	})

	// spec: BROWSE-003.32
	it('says not saved and offers Try again once more when the retry fails too', async () => {
		const { cull, picture } = await failingFlags()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()

		cull.retrySave.value!()
		await flushPromises()

		expect(cull.writesNotSaved.value).toBe(true)
		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('unflagged')
		expect(cull.retrySave.value).not.toBeNull()
	})

	// spec: BROWSE-003.32
	it('does not write a change saved meanwhile a second time', async () => {
		const { cull, flags, picture, mend } = await failingFlags()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()
		const retry = cull.retrySave.value!
		mend()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()

		retry()
		await flushPromises()

		expect(saved(flags.saves)).toEqual([[4, 'picked']])
		expect(cull.retrySave.value).toBeNull()
	})

	// spec: BROWSE-003.32
	it('rates again the picture whose sidecar was not written', async () => {
		const failing: Record<string, SidecarFailureReason> = { IMG_10: 'locked' }
		const { cull, writes, picture, open } = cullWith({ failing })
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 3 }, [picture('IMG_10')])
		await flushPromises()
		delete failing.IMG_10
		writes.length = 0

		cull.retrySave.value!()
		await flushPromises()

		expect(writes.map((write) => write.map(({ name, decision }) => [name, decision.rating]))).toEqual([[['IMG_10', 3]]])
		expect(cull.decisionOf(picture('IMG_10')).rating).toBe(3)
		expect(cull.writesNotSaved.value).toBe(false)
	})

	// spec: BROWSE-003.32
	it('writes the sidecar again when only it lagged behind a saved flag', async () => {
		const failing: Record<string, SidecarFailureReason> = { IMG_10: 'locked' }
		const { cull, flags, writes, picture, open } = cullWith({ failing, writeFlags: true })
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])
		await flushPromises()
		delete failing.IMG_10
		writes.length = 0
		flags.saves.length = 0

		cull.retrySave.value!()
		await flushPromises()

		expect(writes.map((write) => write.map(({ name, decision }) => [name, decision.flag]))).toEqual([[['IMG_10', 'picked']]])
		expect(flags.saves).toEqual([])
		expect(cull.writesNotSaved.value).toBe(false)
	})

	// spec: BROWSE-003.32
	it('stays not saved when one write of the retry succeeds after another failed', async () => {
		const failing: Record<string, SidecarFailureReason> = { IMG_10: 'locked' }
		const { cull, flags, picture, open } = cullWith({ failing })
		await open(SET, ENTRIES)
		await flushPromises()
		const save = flags.api.save
		flags.api.save = async () => {
			throw new Error('500')
		}
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		cull.decide({ kind: 'rating', rating: 3 }, [picture('IMG_10')])
		await flushPromises()
		flags.api.save = save

		cull.retrySave.value!()
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('picked')
		expect(cull.writesNotSaved.value).toBe(true)
		expect(cull.retrySave.value).not.toBeNull()
	})

	// spec: BROWSE-003.32
	it('offers Try again once more when writing the sidecar again fails', async () => {
		const { cull, picture, open } = cullWith({ failing: { IMG_10: 'locked' }, writeFlags: true })
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])
		await flushPromises()

		cull.retrySave.value!()
		await flushPromises()

		expect(cull.writesNotSaved.value).toBe(true)
		expect(cull.retrySave.value).not.toBeNull()
	})

	// spec: BROWSE-003.32
	it('writes again a rating whose sidecar write ended without an answer', async () => {
		const { cull, sidecars, writes, picture, open } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		const write = sidecars.write
		const rejected = async () => {
			throw new Error('timeout')
		}
		Object.assign(sidecars, { write: rejected })
		cull.decide({ kind: 'rating', rating: 3 }, [picture('IMG_10')])
		await flushPromises()
		cull.retrySave.value!()
		await flushPromises()
		expect(cull.writesNotSaved.value).toBe(true)
		Object.assign(sidecars, { write })

		cull.retrySave.value!()
		await flushPromises()

		expect(writes.map((each) => each.map(({ name, decision }) => [name, decision.rating]))).toEqual([[['IMG_10', 3]]])
		expect(cull.writesNotSaved.value).toBe(false)
	})

	// spec: BROWSE-003.32, XMP-003.43
	it('offers no sidecar write of a flag after writing flags to the sidecars is turned off', async () => {
		const { cull, settings, picture, open } = cullWith({ failing: { IMG_10: 'locked' }, writeFlags: true })
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])
		await flushPromises()

		settings.value = { ...settings.value, writeFlagsToXmp: false }

		expect(cull.retrySave.value).toBeNull()
	})

	// spec: BROWSE-003.32
	it('offers nothing after a failed save from the group of similar photos', async () => {
		const { cull, picture } = await failingFlags()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()

		await cull.saveFlags([{ fileId: 1, flag: 'picked', keepRaw: false }])

		expect(cull.writesNotSaved.value).toBe(true)
		expect(cull.retrySave.value).toBeNull()
	})

	// spec: BROWSE-003.32
	it('offers nothing once another folder is open', async () => {
		const { cull, picture, open } = await failingFlags()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()

		await open(SET, [])

		expect(cull.retrySave.value).toBeNull()
	})
})
