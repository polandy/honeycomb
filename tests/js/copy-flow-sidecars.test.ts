// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyStart } from '../../src/api/index.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useCopyFlow } from '../../src/copy/copy-flow.ts'
import { FlagsStillSavingError } from '../../src/logic/timed-request.ts'
import { copyFixture, copyJobOf, SINGLE } from './copy-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const LISTED = listingEntry(14, '/In/B.JPG.xmp', { etag: 'listed' })
const SAVED = { ...LISTED, etag: 'saved' }
const CREATED = listingEntry(15, '/In/B.xmp', { etag: 'created' })
const FAILED = copyJobOf({ state: 'done', conflict: 'skip', photos: [{ pictureId: 4, result: 'failed', files: [{ fileId: 4, name: 'B.JPG', result: 'failed', reason: 'changed' }] }] })
/** What a request sends of the photo with both sidecars as honeycomb last saved them. */
const WITH_SAVES = [{ files: [{ fileId: 4, etag: 'etag-4', kind: 'rendered' }, { fileId: 14, etag: 'saved', kind: 'sidecar' }, { fileId: 15, etag: 'created', kind: 'sidecar' }] }]

/** A copy flow over a photo listed with one sidecar; `sidecars` holds what `current` gives, `flush` changes it. */
function flowWith(sidecars: ListingEntry[], flush: (land: (saved: ListingEntry[]) => void) => Promise<void>) {
	const listed: Picture<ListingEntry> = { ...SINGLE, sidecars: [LISTED] }
	let held = sidecars
	const { context } = copyFixture()
	const start = vi.fn(async (_start: CopyStart) => copyJobOf())
	const flow = useCopyFlow({
		...context,
		view: () => [listed],
		start,
		flush: () => flush((saved) => {
			held = saved
		}),
		current: (picture) => ({ ...picture, sidecars: held }),
	})
	/** Opens the dialog on the photo with a checked target. */
	const opened = async () => {
		flow.open([listed])
		flow.choose('/Sorted')
		await flushPromises()
	}
	return { flow, start, context, opened }
}

describe('useCopyFlow: honeycomb\'s own sidecar saves', () => {
	// spec: MOVE-006.37
	it('counts and probes the sidecars as honeycomb last saved them when the dialog opens', async () => {
		const { flow, context, opened } = flowWith([SAVED, CREATED], async () => {})

		await opened()

		expect(flow.plan.value.files).toBe(3)
		expect(context.probe).toHaveBeenCalledWith('/Sorted', 'whole', WITH_SAVES)
	})

	// spec: MOVE-006.37
	it('waits for the saves in flight, then sends what they wrote', async () => {
		let land = () => {}
		const { flow, start, opened } = flowWith([LISTED], (saved) => new Promise((resolve) => {
			land = () => {
				saved([SAVED, CREATED])
				resolve()
			}
		}))
		await opened()

		const confirming = flow.confirm()
		await flushPromises()
		expect(start).not.toHaveBeenCalled()
		expect(flow.busy.value).toBe(true)
		land()
		await confirming

		expect(start.mock.calls[0]![0].pictures).toEqual(WITH_SAVES)
	})

	// spec: MOVE-006.37
	it('tries the failed photos again with what honeycomb saved since', async () => {
		const { flow, start } = flowWith([LISTED], async (saved) => saved([SAVED, CREATED]))

		await flow.retry(FAILED)

		expect(start.mock.calls[0]![0].pictures).toEqual(WITH_SAVES)
	})

	// spec: MOVE-006.37
	it.each(['confirm', 'retry'] as const)('starts nothing on %s and says the flags are still saving when the wait runs out', async (action) => {
		const { flow, start, context, opened } = flowWith([LISTED], () => Promise.reject(new FlagsStillSavingError()))
		await opened()

		await (action === 'confirm' ? flow.confirm() : flow.retry(FAILED))

		expect(start).not.toHaveBeenCalled()
		expect(context.error).toHaveBeenCalledWith('Your flags are still saving, so nothing was copied. Try again in a moment.')
		expect(flow.busy.value).toBe(false)
		expect(flow.pictures.value).not.toBeNull()
	})
})
