// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { MoveFailure, MoveReport } from '../../src/logic/move-report.ts'

import { describe, expect, it } from 'vitest'
import { RequestTimeoutError, TrashBinOffError } from '../../src/api/index.ts'
import { filesOf } from '../../src/logic/delete-summary.ts'
import { FlagsStillSavingError } from '../../src/logic/timed-request.ts'
import { movedBackText, movedText, moveFailedText, moveFailureReason, moveNote, numberFallbackText } from '../../src/move/move-text.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

const FAILURES: MoveFailure[] = ['notFound', 'changed', 'notPermitted', 'locked', 'exists', 'failed', 'skipped', 'movedBack', 'otherStorage', 'noTrashBin', 'tooLarge', 'notSent', 'noAnswer', 'unlisted']
const [FILE] = filesOf(pictureOf(listingEntry(1, '/In/DSC_1.JPG')))
const moved = { file: FILE!, from: '/In/DSC_1.JPG', path: '/Out/DSC_1.JPG', fileId: 1, etag: 'e' }

/** A report of `count` moved files and `failed` failed ones, `pictures` of them whole. */
function report(count: number, failed: number, pictures: number): MoveReport {
	return {
		moved: Array.from({ length: count }, () => moved),
		failed: Array.from({ length: failed }, () => ({ file: FILE!, result: 'locked' as const })),
		pictures,
		replaced: 0,
	}
}

describe('move texts', () => {
	// spec: MOVE-004.12
	it('names each reason a file did not move in its own words', () => {
		expect(new Set(FAILURES.map(moveFailureReason)).size).toBe(FAILURES.length)
	})

	// spec: MOVE-004.43
	it('says that a folder could not be listed again, and counts its files as not sent', () => {
		expect(moveFailureReason('unlisted')).toBe('Not sent: its folder could not be listed again')
		const unlisted = { ...report(1, 1, 1), failed: [{ file: FILE!, result: 'unlisted' as const }, { file: FILE!, result: 'notSent' as const }] }
		expect(movedText(unlisted, '/Out')).toBe('Moved 1 file to Out · 2 not sent')
	})

	// spec: MOVE-002.11
	it('says a file stays inside its shared folder or storage', () => {
		expect(moveFailureReason('otherStorage')).toBe('Not moved: the target is outside the shared folder or storage the file is on')
	})

	// spec: MOVE-004.23
	it('says why a file to replace would not go to the trash bin', () => {
		expect(moveFailureReason('noTrashBin')).toBe('Not moved: the file it would replace has no trash bin on its storage')
		expect(moveFailureReason('tooLarge')).toBe('Not moved: the file it would replace is larger than the trash bin allows')
	})

	// spec: MOVE-004.9
	it('names the one picture or counts the photos, and names the folder', () => {
		expect(movedText(report(1, 0, 1), '/Photos/Best')).toBe('Moved DSC_1 to Best')
		expect(movedText(report(3, 0, 2), '/Photos/Best')).toBe('Moved 2 photos to Best')
	})

	// spec: MOVE-004.12
	it('counts moved and failed files', () => {
		expect(movedText(report(3, 1, 1), '/Photos/Best')).toBe('Moved 3 files to Best · 1 failed')
	})

	// spec: MOVE-004.11
	it('counts the files moved back and those that stayed', () => {
		expect(movedBackText(2, 0)).toBe('Moved 2 files back')
		expect(movedBackText(1, 1)).toBe('Moved 1 file back · 1 failed')
	})

	// spec: MOVE-004.13
	it('says the trash bin is off, or that the move failed', () => {
		expect(moveFailedText(new TrashBinOffError('off'))).toContain('trash bin is off')
		expect(moveFailedText(new Error('down'))).toBe('Could not move the photos; reload the folder to see what changed.')
	})

	// spec: DELETE-002.31
	it('says the flags are still saving', () => {
		expect(moveFailedText(new FlagsStillSavingError())).toBe('Your flags are still saving, so nothing was moved. Try again in a moment.')
	})

	// spec: APP-004.6
	it('says what the server refused in the request', () => {
		const refused = (reason: string) => Object.assign(new Error('Bad'), { response: { status: 400, data: { error: 'request', reason } } })

		expect(moveFailedText(refused('bad-path'))).toBe('Could not move the photos: a target path is not valid. Nothing moved.')
		expect(moveFailedText(refused('conflict'))).toBe('Could not move the photos: a file is both moved and replaced. Nothing moved.')
		expect(moveFailedText(refused('too-many'))).toBe('Could not move the photos; reload the folder to see what changed.')
	})

	// spec: MOVE-004.20
	it('says the server did not answer in time', () => {
		expect(moveFailedText(new RequestTimeoutError(90_000))).toBe('The server did not answer within 90 s; reload the folder to see what moved.')
	})

	// spec: MOVE-004.7
	it('says replaced files stay in the trash bin only with a Replace', () => {
		expect(moveNote(false)).toBe('Moved on the server: shares, tags, comments and decisions stay with the files. Undo moves them back.')
		expect(moveNote(true)).toBe('Moved on the server: shares, tags, comments and decisions stay with the files. Undo moves them back; replaced files stay in the Nextcloud trash bin.')
	})

	// spec: MOVE-001.10
	it('says a picture is numbered by its place in the move', () => {
		expect(numberFallbackText()).toBe('numbered by its place in the move: its file name does not end in digits')
	})
})
