// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagItem } from '../../src/cull/flags-api.ts'
import type { SidecarFailureReason } from '../../src/logic/sidecar-sync.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { FLAG_SAVE_TIMEOUT_MS, RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { logger } from '../../src/shared/logger.ts'
import { ENTRIES, SET, stored } from './app-cull.ts'
import { access, cullWith } from './cull-sidecars-fake.ts'

/** READ and UPDATE without CREATE. */
const NO_CREATE = 3
const NAMES = ['IMG_2', 'IMG_10', 'IMG_9']

describe('useCull: a read-only picture', () => {
	// spec: XMP-008.13
	it('changes nothing and saves nothing for any of the six values, alone or in a step', async () => {
		const { cull, writes, tagWrites, flags, picture, open } = cullWith()
		await open(SET, ENTRIES, access({ '/Trip/A': NO_CREATE }))
		await flushPromises()
		const before = NAMES.map((name) => cull.decisionOf(picture(name)))

		for (const intent of [{ kind: 'flag', flag: 'picked' }, { kind: 'rating', rating: 4 }, { kind: 'colourLabel', colourLabel: 'red' }, { kind: 'keepRaw' }] as const) {
			expect(cull.decide(intent, [picture('IMG_10')])).toBeNull()
			expect(cull.decide(intent, [picture('IMG_10'), picture('IMG_9')])).toBeNull()
		}
		expect(cull.tag({ added: ['Anna'], removed: [] }, [picture('IMG_10'), picture('IMG_9')])).toBeNull()
		expect(cull.pickRest(picture('IMG_10'), [picture('IMG_9')])).toBeNull()
		await flushPromises()

		expect(NAMES.map((name) => cull.decisionOf(picture(name)))).toEqual(before)
		expect(cull.tags.tagsOf(picture('IMG_10'))).toEqual([])
		expect([flags.saves, writes, tagWrites]).toEqual([[], [], []])
	})
})

describe('useCull: a failed write is taken back', () => {
	// spec: XMP-008.18
	it('saves the same flag of the same photos again on Try again, as an ordinary decision with its undo', async () => {
		const { cull, flags, picture, open, tryAgain } = cullWith({ stored: [stored(1, 'rejected')] })
		await open(SET, ENTRIES)
		await flushPromises()
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const save = flags.api.save
		flags.api.save = async () => {
			throw new Error('500')
		}
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()
		flags.api.save = save
		flags.saves.length = 0

		tryAgain[0]!()
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['picked', 'picked'])
		expect(flags.saves.flat().map(({ fileId, flag }) => [fileId, flag])).toEqual([[1, 'picked'], [4, 'picked']])
		cull.undo()
		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['rejected', 'unflagged'])
	})

	// spec: XMP-008.18
	it('leaves a photo alone on Try again when its flag changed since the take-back', async () => {
		const { cull, flags, picture, open, tryAgain } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const save = flags.api.save
		flags.api.save = async () => {
			throw new Error('500')
		}
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()
		flags.api.save = save
		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture('IMG_9')])
		await flushPromises()

		tryAgain[0]!()
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['picked', 'rejected'])
	})

	// spec: XMP-008.15, XMP-008.16
	it.each<[SidecarFailureReason]>([['locked'], ['notPermitted'], ['changed'], ['failed'], ['not-xmp'], ['noSpace']])('gives back the earlier rating of the picture whose sidecar answers %s, and keeps the others', async (reason) => {
		const failing: Record<string, SidecarFailureReason> = {}
		const { cull, picture, open } = cullWith({ failing })
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'rating', rating: 1 }, [picture('IMG_10')])
		await flushPromises()
		failing.IMG_10 = reason

		cull.decide({ kind: 'rating', rating: 3 }, NAMES.map(picture))
		expect(cull.decisionOf(picture('IMG_10')).rating).toBe(3)
		await flushPromises()

		expect(NAMES.map((name) => cull.decisionOf(picture(name)).rating)).toEqual([3, 1, 3])
	})

	// spec: XMP-008.17
	it('gives both pictures back their earlier flag when the flag save fails, and says how many', async () => {
		const { cull, flags, picture, open, notSaved } = cullWith({ stored: [stored(1, 'rejected')] })
		await open(SET, ENTRIES)
		await flushPromises()
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		flags.api.save = async () => {
			throw new Error('500')
		}

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		expect(cull.decisionOf(picture('IMG_2')).flag).toBe('picked')
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['rejected', 'unflagged'])
		expect(notSaved).toEqual([2])
		expect(error).toHaveBeenCalledWith('Could not save the flags; they are taken back', expect.anything())
		error.mockRestore()
	})

	// spec: XMP-008.17
	it('gives back the decided flag when the save of its undo fails', async () => {
		const { cull, flags, picture, open, notSaved } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		await flushPromises()
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		flags.api.save = async () => {
			throw new Error('500')
		}

		cull.undo()
		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('unflagged')
		await flushPromises()

		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('picked')
		expect(notSaved).toEqual([1])
		error.mockRestore()
	})

	// spec: XMP-008.17
	it('saves the flag of a picture whose sidecar is locked', async () => {
		const { cull, flags, picture, open, notSaved } = cullWith({ failing: { IMG_10: 'locked' } })
		await open(SET, ENTRIES)
		await flushPromises()

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_10')])
		await flushPromises()

		expect(flags.saves.map((items) => items.map(({ fileId }) => fileId).sort())).toEqual([[2, 3]])
		expect(cull.decisionOf(picture('IMG_10')).flag).toBe('picked')
		expect(notSaved).toEqual([])
	})

	// spec: XMP-008.17
	it('takes back only the picture whose id the server skips', async () => {
		const { cull, flags, picture, open, notSaved } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		flags.api.save = async (items) => ({ saved: items.map(({ fileId }) => fileId).filter((fileId) => fileId !== 4), skipped: [{ fileId: 4, reason: 'notPermitted' }] })

		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['rejected', 'unflagged'])
		expect(notSaved).toEqual([1])
		expect(warn).toHaveBeenCalledOnce()
		warn.mockRestore()
	})
})

describe('useCull: Pick this, reject the rest with a failed write', () => {
	// spec: KEYS-001.13, XMP-008.17
	it('gives back only the photo whose flag the server skips, keeps the others and says how many', async () => {
		const { cull, flags, picture, open, notSaved } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		flags.api.save = async (items) => ({ saved: items.map(({ fileId }) => fileId).filter((fileId) => fileId !== 4), skipped: [{ fileId: 4, reason: 'notPermitted' }] })

		cull.pickRest(picture('IMG_2'), [picture('IMG_10'), picture('IMG_9')])
		await flushPromises()

		expect(NAMES.map((name) => cull.decisionOf(picture(name)).flag)).toEqual(['picked', 'rejected', 'unflagged'])
		expect(notSaved).toEqual([1])
		expect(warn).toHaveBeenCalledOnce()
		warn.mockRestore()
	})
})

describe('useCull: Clear picks/rejects', () => {
	// spec: GRID-001.22
	it('resets the rateable flagged or kept pictures as one undo step, saves their rows and writes no sidecar', async () => {
		const { cull, writes, flags, picture, open } = cullWith({ stored: [stored(1, 'picked'), { ...stored(2, 'rejected'), keepRaw: true }, { ...stored(3, 'rejected'), keepRaw: true }, stored(4, 'picked')] })
		await open(SET, ENTRIES, access({ '/Trip/B': NO_CREATE }))
		await flushPromises()
		expect(cull.clearable.value).toBe(2)

		expect(cull.clearFlags()?.names.toSorted()).toEqual(['IMG_10', 'IMG_9'])
		await flushPromises()

		expect(NAMES.map((name) => [cull.decisionOf(picture(name)).flag, cull.decisionOf(picture(name)).keepRaw])).toEqual([['picked', false], ['unflagged', false], ['unflagged', false]])
		expect(cull.clearable.value).toBe(0)
		expect(flags.saves.map((items) => items.toSorted((a, b) => a.fileId - b.fileId))).toMatchObject([[2, 3, 4].map((fileId) => ({ fileId, flag: 'unflagged', keepRaw: false }))])
		expect(writes).toEqual([])
		cull.undo()
		expect(cull.decisionOf(picture('IMG_10'))).toMatchObject({ flag: 'rejected', keepRaw: true })
		expect(cull.decisionOf(picture('IMG_9'))).toMatchObject({ flag: 'picked', keepRaw: false })
	})
})

describe('useCull: undo after a delete', () => {
	// spec: KEYS-001.10
	it('skips the steps whose pictures are all gone and takes back the one before', async () => {
		const { cull, picture, open } = cullWith()
		await open(SET, ENTRIES)
		await flushPromises()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_9')])
		cull.decide({ kind: 'flag', flag: 'rejected' }, [picture('IMG_2')])
		cull.removeFiles(new Set([1]))
		await flushPromises()

		const undone = cull.undo()

		expect(undone?.names).toEqual(['IMG_9'])
		expect(cull.decisionOf(picture('IMG_9')).flag).toBe('unflagged')
		expect(cull.undo()).toBeNull()
	})
})

describe('useCull: a flag save without an answer asks the server', () => {
	const TIMED_OUT = new RequestTimeoutError(FLAG_SAVE_TIMEOUT_MS)

	/** A cull with IMG_2 stored rejected whose flag saves time out after the server stored `stores` of them. */
	async function timingOut(stores: (items: readonly FlagItem[]) => readonly FlagItem[]) {
		const opened = cullWith({ stored: [stored(1, 'rejected')], writeFlags: true })
		await opened.open(SET, ENTRIES)
		await flushPromises()
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const save = opened.flags.api.save
		opened.flags.api.save = async (items) => {
			await save(stores(items))
			throw TIMED_OUT
		}
		opened.writes.length = 0
		return opened
	}

	// spec: DECISIONS-001.44
	it('keeps the decisions the server stored and writes them to the sidecars', async () => {
		const { cull, picture, writes, notSaved } = await timingOut((items) => items)

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['picked', 'picked'])
		expect(writes.flat().map(({ name, decision }) => [name, decision.flag])).toEqual([['IMG_2', 'picked'], ['IMG_9', 'picked']])
		expect(notSaved).toEqual([])
		expect(logger.error).not.toHaveBeenCalled()
	})

	// spec: DECISIONS-001.44
	it('takes back the decisions the server did not store', async () => {
		const { cull, picture, notSaved } = await timingOut(() => [])

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['rejected', 'unflagged'])
		expect(notSaved).toEqual([2])
	})

	// spec: DECISIONS-001.44
	it('takes back every decision when the lookup fails too', async () => {
		const { cull, flags, picture, notSaved } = await timingOut((items) => items)
		flags.api.lookup = async () => {
			throw TIMED_OUT
		}

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['rejected', 'unflagged'])
		expect(notSaved).toEqual([2])
	})

	// spec: DECISIONS-001.44
	it('shows the flag another tab saved, not the one before the decision', async () => {
		const { cull, picture, notSaved } = await timingOut((items) => items.map((item) => item.fileId === 4 ? { ...item, flag: 'rejected' } : item))

		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2'), picture('IMG_9')])
		await flushPromises()

		expect([cull.decisionOf(picture('IMG_2')).flag, cull.decisionOf(picture('IMG_9')).flag]).toEqual(['picked', 'rejected'])
		expect(notSaved).toEqual([1])
	})
})
