// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FooterRun } from '../../../src/selection-folders/footer-status.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import StepFooter from '../../../src/selection-folders/components/StepFooter.vue'
import { nextStepText } from '../../../src/selection-folders/footer-status.ts'
import { statusRegion } from '../../../src/shared/status-region.ts'

const pressed: string[] = []

/** A tagging run in the middle. */
function runOf(overrides: Partial<FooterRun> = {}): FooterRun {
	return { kind: 'tag', label: 'Tagging photos', state: 'running', paused: false, done: 120, total: 432, text: 'Tagging 120 of 432 photos…', stop: () => pressed.push('stop'), left: [], actions: [], direct: null, ...overrides }
}

function footer(run: FooterRun | null, resting = '') {
	return mount(StepFooter, { props: { tagCount: 432, trashCount: 3, tagDisabled: run !== null, trashLocked: true, trashDisabled: false, originalsProtected: false, step: 1, run, resting, next: 'Next: step 2 moves 3 copies to trash' }, attachTo: document.body })
}

const button = (label: string) => [...document.body.querySelectorAll('button')].find((found) => found.textContent.trim() === label)

afterEach(() => {
	document.body.replaceChildren()
	pressed.length = 0
})

describe('the run in the step footer', () => {
	// spec: SELFOLDERS-004.14
	it.each(['scan', 'tag', 'trash', 'move'] as const)('shows a running %s with a moving indicator, its count and Stop', (kind) => {
		const wrapper = footer(runOf({ kind }))

		expect(wrapper.find(`[data-${kind}-run] [data-running]`).exists()).toBe(true)
		expect(wrapper.find('[data-step-text]').text()).toBe('Tagging 120 of 432 photos…')
		expect(wrapper.find('[role="progressbar"]').attributes('aria-valuetext')).toBe('120 of 432 photos')
		button('Stop')!.click()
		expect(pressed).toEqual(['stop'])
	})

	// spec: SELFOLDERS-004.14
	it('says Stopping while the photos in flight finish, and takes no second press', () => {
		footer(runOf({ state: 'stopping' }))

		expect(button('Stop')).toBeUndefined()
		button('Stopping…')!.click()
		expect(pressed).toEqual([])
	})

	// spec: SELFOLDERS-004.14
	it('says what happened and the next step at the end, with the failed photos one press away', async () => {
		const wrapper = footer(runOf({ state: 'partial', text: 'Tagged 431 photos · 1 failed', left: [{ path: '/a/IMG_1.tif', reason: 'read only' }], actions: [{ label: 'Try failed files again', run: () => pressed.push('retry') }] }))

		expect(wrapper.find('[data-running]').exists()).toBe(false)
		expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
		expect(wrapper.find('[data-step-text]').text()).toBe('Tagged 431 photos · 1 failed')
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: step 2 moves 3 copies to trash')
		button('Details')!.click()
		await flushPromises()

		expect(document.body.querySelector('[data-left-photos]')!.textContent.trim()).toBe('/a/IMG_1.tif: read only')
		button('Try failed files again')!.click()
		await flushPromises()
		expect(pressed).toEqual(['retry'])
		expect(document.body.querySelector('[data-left-photos]')).toBeNull()
	})

	// spec: SELFOLDERS-004.14
	it('offers the one action of a run without an answer in place of Details', () => {
		footer(runOf({ kind: 'trash', state: 'failed', left: [{ path: '/a/1.jpg', reason: 'it was not sent' }], direct: { label: 'Reload folder', run: () => pressed.push('reload') } }))

		expect(button('Details')).toBeUndefined()
		button('Reload folder')!.click()
		expect(pressed).toEqual(['reload'])
	})

	// spec: SELFOLDERS-004.14
	it('announces the start, each quarter and the end, but not each count', async () => {
		const wrapper = footer(null)
		const before = statusRegion.serial.value
		await wrapper.setProps({ run: runOf({ done: 0 }) })
		await wrapper.setProps({ run: runOf({ done: 10 }) })
		expect(statusRegion.serial.value).toBe(before + 1)
		await wrapper.setProps({ run: runOf({ done: 120 }) })
		await wrapper.setProps({ run: runOf({ state: 'done', done: 432, text: 'Tagged 432 photos' }) })

		expect(statusRegion.serial.value).toBe(before + 3)
		expect(statusRegion.message.value).toBe('Tagged 432 photos')
	})

	// spec: SELFOLDERS-004.14
	it('shows the tags of an earlier run and the next step while nothing ran', () => {
		const wrapper = footer(null, 'Tagged 432 photos')

		expect(wrapper.find('[data-tags-written] [data-step-text]').text()).toBe('Tagged 432 photos')
		expect(footer(null).find('[data-tags-written]').exists()).toBe(false)
	})
})

describe('nextStepText', () => {
	const counts = { locked: false, tag: 6, trash: 0, move: 0, nothingToTrash: 0, originalsProtected: false }

	// spec: SELFOLDERS-004.14, SELFOLDERS-006.10
	it('names the step that has something to do, in the order of the steps', () => {
		expect([
			{ ...counts, locked: true, tag: 0 },
			{ ...counts, locked: true, trash: 3 },
			{ ...counts, trash: 3, move: 2 },
			{ ...counts, move: 2, nothingToTrash: 1 },
			{ ...counts, nothingToTrash: 2 },
			counts,
		].map(nextStepText)).toEqual([
			'No photo to tag in the ticked folders',
			'Step 2 unlocks when the tags are written.',
			'Next: step 2 moves 3 copies to trash',
			'Next: move 2 photos into trip folders, at the end of the page',
			'No copies to trash in 2 folders',
			'No copies left to trash',
		])
	})

	// spec: SELFOLDERS-004.10, SELFOLDERS-004.14
	it('announces no step the admin switched off and never says that no copy is left while the originals are protected', () => {
		const off = { ...counts, originalsProtected: true }
		expect([
			{ ...off, locked: true, tag: 0 },
			{ ...off, locked: true, trash: 3 },
			{ ...off, trash: 969 },
			{ ...off, trash: 3, nothingToTrash: 1 },
			{ ...off, move: 2 },
			{ ...off, move: 2, nothingToTrash: 1 },
			off,
		].map(nextStepText)).toEqual([
			'No photo to tag in the ticked folders',
			'',
			'',
			'',
			'',
			'No copies to trash in this folder',
			'',
		])
	})
})
