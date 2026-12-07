// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { askStop, begin, finishRun, isStalled, startRun, stopRequested, trashAnswered } from '../../../src/trash/trash-run.ts'

const answer = (photos: number, names: string[] = [], next: string | null = null) => ({ photos, files: photos * 2, bytes: photos * 1000, names, next })

describe('the trash run state', () => {
	// spec: DELETE-002.45
	it('starts preparing with the total of the click and nothing counted', () => {
		expect(startRun(340, 1000)).toEqual({ phase: 'preparing', total: 340, done: 0, files: 0, bytes: 0, startedAt: 1000, elapsedMs: 0, etaMs: null, recent: [], current: null, answeredAt: 1000 })
	})

	// spec: DELETE-002.13
	it('counts once the check passed, with the total that passed', () => {
		const run = begin(startRun(10, 0), 8)
		expect([run.phase, run.total, run.done]).toEqual(['counting', 8, 0])
	})

	// spec: DELETE-002.45
	it('adds each answer and keeps the five photos just moved, the newest first', () => {
		let run = begin(startRun(100, 0), 100)
		run = trashAnswered(run, answer(3, ['a', 'b', 'c'], 'd'), 500)
		run = trashAnswered(run, answer(3, ['d', 'e', 'f'], 'g'), 900)
		expect([run.done, run.files, run.bytes, run.elapsedMs, run.current]).toEqual([6, 12, 6000, 900, 'g'])
		expect(run.recent).toEqual(['f', 'e', 'd', 'c', 'b'])
	})

	// spec: DELETE-002.45
	it('estimates no time left before 30 photos are answered and extrapolates from 30 on', () => {
		let run = begin(startRun(100, 0), 100)
		run = trashAnswered(run, answer(29), 2900)
		expect(run.etaMs).toBeNull()
		run = trashAnswered(run, answer(1), 3000)
		expect(run.etaMs).toBe(7000)
	})

	// spec: DELETE-002.47
	it('is stalled after 10 s without an answer, and not after an answer', () => {
		let run = begin(startRun(5, 0), 5)
		expect([isStalled(run, 9999), isStalled(run, 10_000)]).toEqual([false, true])
		run = trashAnswered(run, answer(1), 10_000)
		expect(isStalled(run, 19_999)).toBe(false)
		expect(isStalled(finishRun(run, 'done', 20_000), 99_999)).toBe(false)
	})

	// spec: DELETE-002.44
	it('asks to stop while running only, and a stopped run is an end', () => {
		const running = begin(startRun(5, 0), 5)
		expect(askStop(running).phase).toBe('stopping')
		const ended = finishRun(running, 'done', 1)
		expect(askStop(ended)).toBe(ended)
		expect(stopRequested(askStop(running))).toBe(true)
		expect(stopRequested(running)).toBe(false)
	})

	// spec: DELETE-002.46
	it('ends in each of the four ends with the elapsed time', () => {
		const run = begin(startRun(5, 100), 5)
		expect((['done', 'partial', 'stopped', 'failed'] as const).map((end) => finishRun(run, end, 600).phase)).toEqual(['done', 'partial', 'stopped', 'failed'])
		expect(finishRun(run, 'done', 600).elapsedMs).toBe(500)
	})
})
