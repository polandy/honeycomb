// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueueProgress } from '../../../src/logic/delete-queue.ts'
import type { DeletePhase, StripFacts } from '../../../src/trash/delete-job-text.ts'

import { describe, expect, it } from 'vitest'
import { folderState, jobStatus, phaseActions, phaseTone } from '../../../src/trash/delete-job-phase.ts'
import { endAnnouncement, panelTitle, stayedNote, stripLines } from '../../../src/trash/delete-job-text.ts'

const PROGRESS: QueueProgress = { total: 6, done: 4, moved: 3, restorable: 3, heldBack: 0, deletedFiles: 0, skipped: 0, unkept: 0, failed: 1, files: 6, bytes: 0, folders: [] }
const FACTS: StripFacts = { folder: '/Photos/Alps', timeLeft: 'counting…', protectedEnd: false, restoreDone: 1, restored: 2, mixed: false, stalled: false, cause: null }

describe('the delete job phases', () => {
	// spec: DELETE-005.23
	it.each([
		['done', 'ok'],
		['restored', 'ok'],
		['partial', 'warn'],
		['failed', 'error'],
		['running', 'neutral'],
		[null, 'neutral'],
	] satisfies [DeletePhase | null, string][])('tones the strip of %s %s', (phase, tone) => {
		expect(phaseTone(phase)).toBe(tone)
	})

	// spec: DELETE-005.24
	it.each([
		['checking', 0, ['stop', 'hide']],
		['running', 0, ['stop', 'hide']],
		['asking', 0, ['stop', 'hide']],
		['done', 2, ['restore', 'close']],
		['stopped', 0, ['close']],
		['partial', 1, ['restore', 'retry', 'close']],
		['failed', 0, ['retry', 'close']],
		['partial', 0, ['retry', 'close']],
		['restored', 0, ['close']],
		['stopping', 0, []],
		[null, 0, []],
	] satisfies [DeletePhase | null, number, string[]][])('offers in %s with %i moved the actions %j', (phase, moved, actions) => {
		expect(phaseActions(phase, moved, 1)).toEqual(actions)
	})

	// spec: DELETE-002.16
	it('offers no Try again at a failed end in which no photo failed', () => {
		expect(phaseActions('failed', 0, 0)).toEqual(['close'])
	})

	// spec: DELETE-005.29
	it.each([
		[3, 3, 3, false, 'failed'],
		[3, 1, 3, false, 'partial'],
		[3, 0, 3, false, 'done'],
		[1, 0, 3, true, 'current'],
		[1, 1, 3, false, 'queued'],
	] satisfies [number, number, number, boolean, string][])('names a folder with %i of %i done, %i failed, current %s %s', (done, failed, total, current, state) => {
		expect(folderState(done, failed, total, current)).toBe(state)
	})

	// spec: DELETE-005.25
	it.each([
		['done', 'done'],
		['restored', 'done'],
		['partial', 'partial'],
		['stopped', 'stopped'],
		['failed', 'failed'],
		['stopping', 'stopping'],
		['asking', 'running'],
	] satisfies [DeletePhase, string][])('lists %s under Background jobs as %s', (phase, status) => {
		expect(jobStatus(phase)).toBe(status)
	})
})

describe('the delete job texts', () => {
	// spec: DELETE-005.23, DELETE-005.24
	it.each([
		['checking', ['Checking the photos…', '6 rejected photos in 0 folders']],
		['running', ['Moving to trash · 4 of 6', 'Alps · counting…']],
		['asking', ['A decision waits', 'Some files cannot go to the trash bin']],
		['stopping', ['Stopping…', 'Waiting for the requests on their way']],
		['partial', ['Moved 3 of 6 · 1 failed', 'Tap for details and Try again']],
		['stopped', ['Stopped: moved 3 of 6', '2 rejected photos not moved']],
		['failed', ['Not moved', '1 photo failed']],
		['restoring', ['Restoring · 1 of 3', 'From the Nextcloud trash bin']],
		['restored', ['Restored 2 photos', 'They are rejected again']],
	] satisfies [DeletePhase, [string, string]][])('words the strip in %s', (phase, lines) => {
		expect(stripLines(phase, PROGRESS, FACTS)).toEqual(lines)
	})

	// spec: DELETE-005.24
	it.each([
		['stopping', 'Stopping…'],
		['partial', 'Moved to trash, with problems'],
		['failed', 'Not moved'],
		['done', 'Moved to trash'],
		['stopped', 'Moved to trash'],
		['restoring', 'Restoring from the trash bin'],
		['restored', 'Restored'],
		['running', 'Moving to trash'],
	] satisfies [DeletePhase, string][])('titles the panel in %s %s', (phase, title) => {
		expect(panelTitle(phase, PROGRESS)).toBe(title)
	})

	// spec: DELETE-005.13
	it('says nothing when no photo stayed in place', () => {
		expect(stayedNote(0)).toBe('')
		expect(stayedNote(2)).toBe('2 photos stayed in place: they changed or were rescued since the listing.')
	})

	// spec: DELETE-005.41
	it('announces a partial and a stopped end', () => {
		expect(endAnnouncement('partial', PROGRESS, FACTS)).toBe('Moved 3 of 6 photos to trash; 1 failed.')
		expect(endAnnouncement('stopped', PROGRESS, FACTS)).toBe('Stopped: moved 3 of 6. 2 rejected photos not moved.')
	})
})
