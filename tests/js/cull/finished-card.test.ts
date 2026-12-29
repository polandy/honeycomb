// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../../src/logic/folder-row.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useFinishedCard } from '../../../src/cull/finished-card.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

const ROW = { fileId: 7, path: '/Trip' } as FolderRow

function setup(options: { capped?: boolean, protectedOriginals?: boolean, finishing?: FolderRow | null } = {}) {
	const pictures: Picture<ListingEntry>[] = [pictureOf(listingEntry(1, '/Trip/A.NEF'), listingEntry(101, '/Trip/A.jpg'))]
	const dialog = ref<unknown>(null)
	const calls: string[] = []
	const markFinished = vi.fn(async (after?: (row: FolderRow) => Promise<void>) => {
		await after?.(ROW)
	})
	const keepRaws = vi.fn(() => Promise.resolve())
	const card = useFinishedCard({
		pictures: () => pictures,
		decisionOf: () => UNDECIDED,
		flush: () => Promise.resolve(),
		check: (all) => Promise.resolve({ passed: [...all], skipped: [] }),
		start: () => Promise.resolve(),
		folderMode: () => DEFAULT_PAIRING_SETTINGS.folderMode,
		keepRaws,
		toastError: vi.fn(),
		home: { finishing: ref(options.finishing === undefined ? ROW : options.finishing), markFinished, refreshQuietly: () => Promise.resolve() },
		capped: () => options.capped === true,
		rejected: () => 3,
		originalsProtected: options.protectedOriginals === true,
		session: { close: () => calls.push('close'), leave: () => calls.push('leave'), back: () => calls.push('back') },
		deleting: { review: () => calls.push('review'), removeRawsOf: (chosen) => calls.push(`remove ${chosen.length}`), dialog },
	})
	return { card, dialog, calls, markFinished, keepRaws, pictures }
}

describe('useFinishedCard', () => {
	// spec: FOLDERS-008.8
	it('is markable for an open folder row and not for a cut folder set or without a row', () => {
		expect(setup().card.value.markable).toBe(true)
		expect(setup({ capped: true }).card.value.markable).toBe(false)
		expect(setup({ finishing: null }).card.value.markable).toBe(false)
	})

	// spec: FOLDERS-008.32
	it('offers no reject review with protected originals and passes the protection on', () => {
		const protectedCard = setup({ protectedOriginals: true }).card.value
		expect(protectedCard.rejects).toBe(0)
		expect(protectedCard.originalsProtected).toBe(true)
		expect(setup().card.value.rejects).toBe(3)
	})

	// spec: FOLDERS-008.33
	it('sets the card aside for the summary of the open pictures and brings it back when the dialog closes', async () => {
		const { card, dialog, calls } = setup()

		card.value.onReviewRaws()
		dialog.value = { kind: 'raws' }
		await nextTick()
		dialog.value = null
		await nextTick()

		expect(calls).toEqual(['leave', 'remove 1', 'back'])
	})

	// spec: FOLDERS-008.29
	it('hands the choice to the folder once it is marked done', async () => {
		const { card, keepRaws, markFinished } = setup()

		card.value.onMarkDone('keep')
		await flushPromises()

		expect(keepRaws).toHaveBeenCalledWith(7)
		expect(markFinished).toHaveBeenCalledOnce()
	})
})
