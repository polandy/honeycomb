// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { useLoupeStatus } from '../../src/loupe/loupe-status.ts'

describe('useLoupeStatus', () => {
	it('starts empty with the bar hidden', () => {
		const status = useLoupeStatus()
		expect(status.line.value).toBeNull()
		expect(status.barShown.value).toBe(false)
	})

	// spec: LOUPE-002.26
	it('says a change, each replacing the one before', () => {
		const status = useLoupeStatus()
		status.say('Rejected IMG_1')
		status.say('Picked IMG_2')
		expect(status.line.value).toEqual({ text: 'Picked IMG_2', failed: false })
	})

	// spec: LOUPE-002.29
	it('says a failure with Try again, which clears the line and runs the retry once', () => {
		const status = useLoupeStatus()
		const runs: string[] = []
		status.fail('Not saved: IMG_1', () => runs.push('again'))
		expect(status.line.value).toEqual({ text: 'Not saved: IMG_1', failed: true })

		status.tryAgain()
		status.tryAgain()

		expect(runs).toEqual(['again'])
		expect(status.line.value).toBeNull()
	})

	it('drops the retry of a failure a later change replaced', () => {
		const status = useLoupeStatus()
		const runs: string[] = []
		status.fail('Not saved: IMG_1', () => runs.push('again'))
		status.say('Rejected IMG_2')
		status.tryAgain()
		expect(runs).toEqual([])
		expect(status.line.value).toEqual({ text: 'Rejected IMG_2', failed: false })
	})

	it('clears the line', () => {
		const status = useLoupeStatus()
		status.say('Rejected IMG_1')
		status.clear()
		expect(status.line.value).toBeNull()
	})
})
