// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { countOfText, factsText, failedText, foundSoFarText, jobRowText, noAnswerText, partialText, stoppedText, stoppingBatchText, stoppingText } from '../../src/shared/feedback-text.ts'
import { announcedStep, BACKGROUND_LIMIT_MS, feedbackLevel, INSTANT_LIMIT_MS, isRunEnd, PROGRESS_LIMIT_MS, PROGRESS_MIN_ITEMS, PROGRESS_MIN_REQUESTS } from '../../src/shared/feedback.ts'
import { useStatusRegion } from '../../src/shared/status-region.ts'

const ONE_CALL = { local: false, expectedMs: 500, items: 1, requests: 1 }

describe('feedbackLevel', () => {
	// spec: APP-005.1
	it('keeps a local action under the instant limit instant, and one at the limit too', () => {
		expect(feedbackLevel({ local: true, expectedMs: 10, items: 1, requests: 0 })).toBe('instant')
		expect(feedbackLevel({ local: true, expectedMs: INSTANT_LIMIT_MS, items: 1, requests: 0 })).toBe('instant')
		expect(feedbackLevel({ local: true, expectedMs: INSTANT_LIMIT_MS + 1, items: 1, requests: 0 })).toBe('busy')
	})

	// spec: APP-005.1
	it('makes one server call busy, up to the progress limit', () => {
		expect(feedbackLevel(ONE_CALL)).toBe('busy')
		expect(feedbackLevel({ ...ONE_CALL, expectedMs: PROGRESS_LIMIT_MS })).toBe('busy')
		expect(feedbackLevel({ ...ONE_CALL, items: PROGRESS_MIN_ITEMS - 1 })).toBe('busy')
	})

	// spec: APP-005.1
	it('shows progress past the progress limit, from 20 items or from 2 requests', () => {
		expect(feedbackLevel({ ...ONE_CALL, expectedMs: PROGRESS_LIMIT_MS + 1 })).toBe('progress')
		expect(feedbackLevel({ ...ONE_CALL, items: PROGRESS_MIN_ITEMS })).toBe('progress')
		expect(feedbackLevel({ ...ONE_CALL, requests: PROGRESS_MIN_REQUESTS })).toBe('progress')
		expect(feedbackLevel({ local: true, expectedMs: 10, items: PROGRESS_MIN_ITEMS, requests: 0 })).toBe('progress')
	})

	// spec: APP-005.1
	it('makes a run past the background limit or on a page of its own a job, and leaves ambient work silent', () => {
		expect(feedbackLevel({ ...ONE_CALL, expectedMs: BACKGROUND_LIMIT_MS + 1 })).toBe('job')
		expect(feedbackLevel({ ...ONE_CALL, expectedMs: BACKGROUND_LIMIT_MS })).toBe('progress')
		expect(feedbackLevel({ ...ONE_CALL, ownPage: true })).toBe('job')
		expect(feedbackLevel({ ...ONE_CALL, expectedMs: BACKGROUND_LIMIT_MS + 1, ambient: true })).toBe('ambient')
	})
})

describe('announcedStep', () => {
	// spec: APP-005.6
	it('counts the quarters reached, never past the last, and 0 for no total', () => {
		expect([0, 84, 85, 169, 170, 254, 255, 339, 340].map((done) => announcedStep(done, 340))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4])
		expect(announcedStep(5, 4)).toBe(4)
		expect(announcedStep(0, 0)).toBe(0)
		expect(announcedStep(1, 1)).toBe(4)
	})
})

describe('isRunEnd', () => {
	// spec: APP-005.4
	it('takes done, partial, stopped and failed as the four ends', () => {
		expect((['running', 'stopping', 'done', 'partial', 'stopped', 'failed'] as const).filter(isRunEnd)).toEqual(['done', 'partial', 'stopped', 'failed'])
	})
})

describe('feedback-text', () => {
	// spec: APP-005.7
	it('counts done of total in the run\'s unit, plural by the total', () => {
		expect(countOfText(12, 340, 'photos')).toBe('12 of 340 photos')
		expect(countOfText(0, 1, 'photos')).toBe('0 of 1 photo')
		expect(countOfText(1200, 4500, 'sidecars')).toBe('1,200 of 4,500 sidecars')
		expect(countOfText(2, 3, 'groups')).toBe('2 of 3 groups')
		expect(countOfText(1, 1, 'sidecars')).toBe('1 of 1 sidecar')
		expect(countOfText(2, 3, 'files')).toBe('2 of 3 files')
		expect(countOfText(0, 1, 'files')).toBe('0 of 1 file')
		expect(countOfText(1, 3, 'folders')).toBe('1 of 3 folders')
		expect(countOfText(0, 1, 'folders')).toBe('0 of 1 folder')
	})

	// spec: APP-005.7
	it('writes the found-so-far, stopping, stopped, partial and failed patterns with a single ellipsis and no space before it', () => {
		expect(foundSoFarText('Scanning', 120)).toBe('Scanning… 120 found so far')
		expect(stoppingText()).toBe('Stopping…')
		expect(stoppingBatchText()).toBe('Stopping… finishing the current batch')
		expect(stoppedText('moved 120 of 340 photos to trash')).toBe('Stopped: moved 120 of 340 photos to trash')
		expect(factsText('Moved 340 photos to trash', '2.1 GB freed')).toBe('Moved 340 photos to trash · 2.1 GB freed')
		expect(partialText('Moved 300 photos to trash', 12, 28)).toBe('Moved 300 photos to trash · 12 failed · 28 not sent')
		expect(partialText('Moved 300 photos to trash', 1, 0)).toBe('Moved 300 photos to trash · 1 failed')
		expect(partialText('Moved 300 photos to trash', 0, 1)).toBe('Moved 300 photos to trash · 1 not sent')
		expect(failedText('Could not move the photos to trash.', 'Nothing was moved.')).toBe('Could not move the photos to trash. Nothing was moved. Try again.')
		expect(noAnswerText()).toBe('No answer in time: it may have run on the server')
	})

	// spec: APP-005.7
	it('writes a job row as name, counts and state, and without a total the count alone', () => {
		expect(jobRowText('Sidecar scan', 4200, 9800, 'running')).toBe('Sidecar scan · 4,200 of 9,800 · Running')
		expect(jobRowText('Sidecar scan', 120, null, 'paused')).toBe('Sidecar scan · 120 · Paused')
		expect((['pausing', 'stopping', 'done', 'partial', 'stopped', 'failed'] as const).map((state) => jobRowText('Scan', 1, 2, state))).toEqual([
			'Scan · 1 of 2 · Pausing…',
			'Scan · 1 of 2 · Stopping…',
			'Scan · 1 of 2 · Done',
			'Scan · 1 of 2 · Partly done',
			'Scan · 1 of 2 · Stopped',
			'Scan · 1 of 2 · Failed',
		])
	})
})

describe('useStatusRegion', () => {
	// spec: APP-005.6
	it('holds the last announcement and counts each one, so the same text twice is announced again', () => {
		const region = useStatusRegion()
		expect([region.message.value, region.serial.value]).toEqual(['', 0])

		region.announce('Moving 0 of 4 photos to trash…')
		region.announce('Moving 0 of 4 photos to trash…')

		expect([region.message.value, region.serial.value]).toEqual(['Moving 0 of 4 photos to trash…', 2])
	})
})
