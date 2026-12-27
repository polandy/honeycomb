// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagAnswer, FlagItem, FlagSaveOptions } from '../../src/cull/flags-api.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/shared/logger.ts'
import { ENTRIES, SET } from './app-cull.ts'
import { cullWith } from './cull-sidecars-fake.ts'

const OUTSIDE = { fileId: 70, flag: 'rejected', keepRaw: false } as const
const COUNTS = { pictures_decided: 1, pictures_rejected: 1 }

/** An open cull whose flag saves the test answers by hand. */
async function heldCull() {
	const { cull, flags, open, picture } = cullWith()
	open(SET, ENTRIES)
	await flushPromises()
	const sent: { items: readonly FlagItem[], options: FlagSaveOptions | undefined }[] = []
	const answers: ((answer: FlagAnswer | Error) => void)[] = []
	flags.api.save = (items, options) => {
		sent.push({ items, options })
		return new Promise((resolve, reject) => answers.push((answer) => (answer instanceof Error ? reject(answer) : resolve(answer))))
	}
	return { cull, sent, answers, picture }
}

describe('useCull: the flags of the loupe\'s group', () => {
	// spec: XMP-008.19, XMP-008.20, XMP-008.27
	it('counts an unanswered save as pending and sends it again as keepalive, with a save order, when the page hides', async () => {
		const { cull, sent, answers } = await heldCull()

		const saved = cull.saveFlags([{ ...OUTSIDE, counts: COUNTS }])
		expect([cull.pendingFlags.value, cull.savingFlags.value]).toEqual([1, 1])
		cull.hideFlags()

		expect(sent.map(({ items, options }) => [items, options?.keepalive])).toEqual([[[{ ...OUTSIDE, counts: COUNTS }], false], [[OUTSIDE], true]])
		const [first, again] = sent.map(({ options }) => options!.order!)
		expect(again!.session).toBe(first!.session)
		expect(again!.seq).toBeGreaterThan(first!.seq)

		answers.forEach((answer) => answer({ saved: [70], skipped: [] }))
		await expect(saved).resolves.toEqual({ failed: [], skipped: [] })
		expect(cull.pendingFlags.value).toBe(0)
	})

	// spec: XMP-008.27
	it('saves a file after the cull\'s own save of it, never beside it', async () => {
		const { cull, sent, answers, picture } = await heldCull()
		cull.decide({ kind: 'flag', flag: 'picked' }, [picture('IMG_2')])

		void cull.saveFlags([{ fileId: 1, flag: 'rejected', keepRaw: false }])
		expect(sent).toHaveLength(1)
		answers[0]!({ saved: [1], skipped: [] })
		await flushPromises()

		expect(sent.map(({ items }) => items.map(({ fileId, flag }) => [fileId, flag]))).toEqual([[[1, 'picked']], [[1, 'rejected']]])
	})

	// spec: XMP-008.22, LOUPE-005.17
	it('names the files a failed save and those the server skipped, and says Not saved', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
		const { cull, answers } = await heldCull()

		const skipped = cull.saveFlags([OUTSIDE, { ...OUTSIDE, fileId: 71 }])
		answers[0]!({ saved: [71], skipped: [{ fileId: 70, reason: 'notPermitted' }] })
		await expect(skipped).resolves.toEqual({ failed: [], skipped: [70] })
		expect([cull.writesNotSaved.value, cull.writesFailed.value]).toEqual([true, 1])

		const stored = cull.saveFlags([OUTSIDE])
		answers[1]!({ saved: [70], skipped: [] })
		await expect(stored).resolves.toEqual({ failed: [], skipped: [] })
		expect(cull.writesNotSaved.value).toBe(false)

		const failed = cull.saveFlags([OUTSIDE])
		answers[2]!(new Error('500'))
		await expect(failed).resolves.toEqual({ failed: [70], skipped: [] })
		expect(cull.writesFailed.value).toBe(2)
	})
})
