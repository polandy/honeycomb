// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { DeleteFlowContext } from '../../src/trash/delete-flow.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { flow, idsOf, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'
import { answeredError, setup } from './trash/delete-job-fixtures.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

/** The grid's delete flow on the delete job over a fake server run, wired as the app does. */
function gridRun(server = fakeRejectsRun(1), extra: Partial<DeleteFlowContext> = {}) {
	const wired: { deleting?: ReturnType<typeof flow>['deleting'] } = {}
	const { job } = setup(server, {
		answered: (files) => wired.deleting!.takeOut(files),
		ended: () => wired.deleting!.ended(),
		restored: (fileIds) => wired.deleting!.restored(fileIds),
	})
	const made = flow({ start: job.startPlanned, queueMarkOf: job.markOf, ...extra })
	wired.deleting = made.deleting
	return { ...made, job, server }
}

/** The file ids the server's run got, in the order sent. */
const sentTo = (server: ReturnType<typeof fakeRejectsRun>) => vi.mocked(server.api.start).mock.calls.flatMap(([pictures]) => idsOf(pictures))

describe('a delete from the grid on the server run', () => {
	// spec: DELETE-002.8, DELETE-002.46, DELETE-002.49
	it('moves exactly the confirmed photo and leaves every other photo, rejected ones too', async () => {
		const { deleting, pictures, toasts, job, server } = gridRun()

		deleting.summarise([SINGLE!])
		await deleting.confirm()

		expect(sentTo(server)).toEqual([[4]])
		expect(server.state.log).toEqual([4])
		expect(pictures.value).toEqual([PAIR, OTHER])
		expect([job.phase.value, job.lines.value[0], toasts]).toEqual(['done', 'Moved 1 photo to trash', []])
	})

	// spec: DELETE-002.42
	it('takes each photo out as its answer lands, the waiting ones marked queued and the next moving', async () => {
		const server = fakeRejectsRun(1)
		const { deleting, pictures } = gridRun(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		const seen: (string | null)[][] = []
		vi.mocked(server.api.step).mockImplementation(async (after) => {
			seen.push(pictures.value.map((picture) => deleting.markOf(picture)))
			return step(after)
		})

		deleting.continueToSummary()
		await deleting.confirm()

		expect(seen).toEqual([['moving', null, 'queued'], [null, 'moving']])
		expect(pictures.value).toEqual([SINGLE])
	})

	// spec: DELETE-002.9, DELETE-002.42
	it('keeps a photo whose file is locked in the grid as Not moved until the strip is closed', async () => {
		const { deleting, pictures, job } = gridRun(fakeRejectsRun(1, { 5: 'locked' }))
		deleting.continueToSummary()
		await deleting.confirm()

		expect(pictures.value).toEqual([SINGLE, OTHER])
		expect([job.phase.value, deleting.markOf(OTHER!), deleting.markOf(SINGLE!)]).toEqual(['partial', 'failed', null])
		job.close()
		expect(deleting.markOf(OTHER!)).toBeNull()
	})

	// spec: DELETE-003.7
	it('keeps a pair whole whose RAW failed, names the file and removes the other RAWs', async () => {
		const [LOCKED, FREE] = picturesOf([
			listingEntry(11, '/Trip/IMG_4.NEF', { mime: 'image/x-dcraw' }),
			listingEntry(12, '/Trip/IMG_4.JPG'),
			listingEntry(13, '/Trip/IMG_4.NEF.xmp', { mime: 'application/octet-stream' }),
			listingEntry(21, '/Trip/IMG_5.NEF', { mime: 'image/x-dcraw' }),
			listingEntry(22, '/Trip/IMG_5.JPG'),
		]) as Picture<ListingEntry>[]
		const { deleting, pictures, job } = gridRun(fakeRejectsRun(1, { 11: 'locked', 13: 'skipped' }), { decisionOf: () => UNDECIDED })
		pictures.value = [LOCKED!, FREE!]

		deleting.removeRaws()
		await deleting.confirm()

		expect(pictures.value[0]).toEqual(LOCKED)
		expect(pictures.value[1]).toMatchObject({ rendered: { fileId: 22 }, raw: null })
		expect(job.lines.value[0]).toBe('Moved 1 of 2 · 1 failed')
		expect(job.panel.value.problems).toEqual([expect.stringMatching(/^IMG_4\.NEF: /)])
	})

	// spec: DELETE-002.11
	it('leaves the grid as it is when the start is refused', async () => {
		const server = fakeRejectsRun()
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { deleting, pictures, job, toasts } = gridRun(server)

		deleting.continueToSummary()
		await deleting.confirm()

		expect(pictures.value).toEqual([PAIR, SINGLE, OTHER])
		expect([job.phase.value, deleting.dialog.value, toasts]).toEqual(['failed', null, []])
	})

	// spec: DELETE-002.49
	it('a second delete from the grid joins the run, and the counts of both are told once at its end', async () => {
		const server = fakeRejectsRun(1)
		const { deleting, deletes, job } = gridRun(server)
		const step = vi.mocked(server.api.step).getMockImplementation()!
		vi.mocked(server.api.step).mockImplementationOnce(async (after) => {
			deleting.summarise([SINGLE!])
			await deleting.confirm()
			return step(after)
		})

		deleting.continueToSummary()
		await deleting.confirm()
		await flushPromises()

		expect(sentTo(server)).toEqual([[2, 1], [5], [4]])
		expect(job.progress.value).toMatchObject({ total: 3, moved: 3 })
		expect(deletes.map(([files, kind]) => [kind, files.length])).toEqual([['rejects', 3], ['chosenPhotos', 1]])
	})

	// spec: DELETE-002.46
	it('brings the photos back into the grid by listing the folder again after Restore', async () => {
		const { deleting, reloads, job } = gridRun()
		deleting.summarise([SINGLE!])
		await deleting.confirm()

		await job.restore()

		expect([job.phase.value, reloads]).toEqual(['restored', [1]])
	})
})
