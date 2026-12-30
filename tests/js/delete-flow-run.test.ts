// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { PairingSettings, Picture } from '../../src/logic/pairing.ts'
import type { DeleteFlowContext } from '../../src/trash/delete-flow.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_PAIRING_SETTINGS, SEPARATE_SUBFOLDERS } from '../../src/logic/pairing.ts'
import { FlagsStillSavingError } from '../../src/logic/timed-request.ts'
import { allPass, flow, idsOf, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'
import { answeredError, setup } from './trash/delete-job-fixtures.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

/** The grid's delete flow on the delete job over a fake server run, wired as the app does. */
function gridRun(server = fakeRejectsRun(1), extra: Partial<DeleteFlowContext> = {}) {
	const wired: { deleting?: ReturnType<typeof flow>['deleting'] } = {}
	const { job } = setup(server, {
		answered: (files) => wired.deleting!.takeOut(files),
		ended: () => wired.deleting!.ended(),
		restored: (fileIds, folders) => wired.deleting!.restored(fileIds, folders),
	})
	const made = flow({ start: job.startPlanned, queueMarkOf: job.markOf, ...extra })
	wired.deleting = made.deleting
	return { ...made, job, server }
}

/** The file ids the server's run got: those that started it, then those that joined. */
const sentTo = (server: ReturnType<typeof fakeRejectsRun>) => [...vi.mocked(server.api.start).mock.calls, ...vi.mocked(server.api.add).mock.calls].flatMap(([pictures]) => idsOf(pictures))

/** Opens another folder set in the cull, which forgets the decisions of the one before. */
function openOther({ pictures, flags }: ReturnType<typeof gridRun>) {
	pictures.value = picturesOf([listingEntry(70, '/Other/IMG_7.JPG', {})])
	flags.clear()
}

describe('a delete whose folder set is no longer open', () => {
	// spec: DELETE-002.10, DELETE-005.29
	it('Try again still sends the confirmed rejects, which the server checks', async () => {
		const run = gridRun()
		vi.mocked(run.server.api.start).mockRejectedValueOnce(answeredError(500))
		run.deleting.review()
		run.deleting.continueToSummary()
		await run.deleting.confirm()
		expect(run.job.phase.value).toBe('failed')
		openOther(run)

		await run.job.retry()

		expect(vi.mocked(run.server.api.start).mock.calls.map(([pictures]) => pictures.map(({ files, flag }) => [files.map(({ fileId }) => fileId), flag]))).toEqual([[[[2, 1], undefined], [[5], undefined]], [[[2, 1], undefined], [[5], undefined]]])
		expect([run.job.phase.value, run.pictures.value.length]).toEqual(['done', 1])
	})

	// spec: DELETE-002.49
	it('sends a chosen photo with the flag it showed at the confirm, so the server can tell a later decision', async () => {
		let saved = (): void => {}
		const run = gridRun(undefined, { flush: () => new Promise((resolve) => (saved = resolve)) })
		run.flags.set(SINGLE, 'picked')
		run.deleting.summarise([SINGLE!])
		const confirmed = run.deleting.confirm()
		await flushPromises()
		openOther(run)
		saved()
		await confirmed

		expect(vi.mocked(run.server.api.start).mock.calls[0]![0].map(({ id, flag }) => [id, flag])).toEqual([[4, 'picked']])
	})

	// spec: DELETE-003.6
	it('checks and sends RAWs by the pairing they were confirmed under', async () => {
		const apart = { ...DEFAULT_PAIRING_SETTINGS, folderMode: { kind: SEPARATE_SUBFOLDERS, rawSubfolder: 'RAW', renderedSubfolder: 'JPEG' } } as const
		let pairing: PairingSettings = apart
		const checkedBy: PairingSettings[] = []
		let saved = (): void => {}
		const run = gridRun(undefined, {
			pairing: () => pairing,
			flush: () => new Promise((resolve) => (saved = resolve)),
			check: (pictures, _flow, by) => {
				checkedBy.push(by)
				return allPass(pictures)
			},
		})
		run.flags.clear()
		run.deleting.removeRaws()
		const confirmed = run.deleting.confirm()
		await flushPromises()
		openOther(run)
		pairing = DEFAULT_PAIRING_SETTINGS
		saved()
		await confirmed

		expect(checkedBy).toEqual([apart])
		expect(vi.mocked(run.server.api.start).mock.calls[0]![0]).toEqual([expect.objectContaining({ id: 1, keep: [2], subfolders: ['RAW', 'JPEG'] })])
	})
})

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

	// spec: DELETE-002.10, DELETE-002.31
	it('never moves a photo rescued between a start that failed and Try again', async () => {
		let saving = true
		const { deleting, flags, job, server } = gridRun(fakeRejectsRun(1), { flush: async () => {
			if (saving) {
				throw new FlagsStillSavingError()
			}
		} })
		deleting.continueToSummary()
		await deleting.confirm()
		expect(job.phase.value).toBe('failed')

		saving = false
		flags.set(OTHER, 'unflagged')
		await job.retry()

		expect(server.state.log).toEqual([1])
	})

	// spec: DELETE-002.49, DELETE-002.10
	it('never moves a chosen photo picked between a refused start and Try again', async () => {
		const server = fakeRejectsRun(1)
		vi.mocked(server.api.start).mockRejectedValueOnce(answeredError(500))
		const { deleting, flags, job } = gridRun(server)
		deleting.summarise([SINGLE!])
		await deleting.confirm()
		flags.set(SINGLE, 'picked')
		await job.retry()

		expect(server.state.log).toEqual([])
		expect(job.panel.value.problems).toEqual([expect.stringMatching(/^IMG_2\.JPG: /)])
	})

	// spec: DELETE-002.49
	it('never moves a chosen photo picked while an earlier delete is still checked', async () => {
		let release = () => {}
		const released = new Promise<void>((resolve) => (release = resolve))
		const { deleting, flags, server } = gridRun(fakeRejectsRun(1), { flush: () => released })
		deleting.continueToSummary()
		const first = deleting.confirm()
		deleting.summarise([SINGLE!])
		const second = deleting.confirm()
		flags.set(SINGLE, 'picked')
		release()
		await Promise.all([first, second])

		expect(server.state.log).toEqual([1, 5])
	})

	// spec: DELETE-002.46
	it('lists the folder again on Restore also for photos moved by Try again', async () => {
		let saving = true
		const { deleting, reloads, job } = gridRun(fakeRejectsRun(1), { flush: async () => {
			if (saving) {
				throw new FlagsStillSavingError()
			}
		} })
		deleting.summarise([SINGLE!])
		await deleting.confirm()
		saving = false
		await job.retry()
		await job.restore()

		expect(reloads).toEqual([1])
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
