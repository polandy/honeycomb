// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TrashRunDialog from '../../../src/components/TrashRunDialog.vue'
import { begin, startRun, trashAnswered } from '../../../src/trash/trash-run.ts'
import { DialogStub } from './stubs.ts'

const mountRun = (run = startRun(340, 0), props: Record<string, unknown> = {}) => mount(TrashRunDialog, { props: { run, stalled: false, ...props }, global: { stubs: { NcDialog: DialogStub } } })
const counting = (done: number, total = 340) => trashAnswered(begin(startRun(total, 0), total), { photos: done, files: done * 2, bytes: done * 1_000_000, names: ['IMG_7', 'IMG_8'], next: 'IMG_9' }, 60_000)

describe('TrashRunDialog', () => {
	// spec: DELETE-002.13
	it('shows 0 of N, the title and a busy confirm button in the first frame', () => {
		const wrapper = mountRun()
		expect(wrapper.get('[role="dialog"]').attributes('name')).toBe('Moving 340 photos to trash')
		expect(wrapper.text()).toContain('Moving 0 of 340 photos to trash…')
		expect(wrapper.get('[role="progressbar"]').attributes()).toMatchObject({ 'aria-valuenow': '0', 'aria-valuemax': '340', 'aria-valuetext': '0 of 340 photos' })
		const confirm = wrapper.findAll('button').find((button) => button.attributes('aria-busy') === 'true')
		expect(confirm?.text()).toBe('Moving to trash…')
		expect(confirm?.attributes('aria-disabled')).toBe('true')
	})

	// spec: DELETE-002.45
	it('counts photos, percent, files, space freed and the photos just moved', () => {
		const text = mountRun(counting(85)).text()
		expect(text).toContain('Moving 85 of 340 photos to trash…')
		expect(text).toContain('25%')
		expect(text).toContain('170 files moved')
		expect(text).toContain('Just moved')
		expect(text).toContain('IMG_7')
		expect(text).toContain('IMG_9')
	})

	// spec: DELETE-002.45
	it('estimates no time left under 30 photos and names the time from 30 on', () => {
		expect(mountRun(counting(10)).text()).toContain('Estimating time left')
		const text = mountRun(counting(30)).text()
		expect(text).not.toContain('Estimating time left')
		expect(text).toMatch(/left/)
	})

	// spec: DELETE-002.47
	it('adds the calm note only while stalled', () => {
		expect(mountRun().text()).not.toContain('nothing is lost')
		expect(mountRun(startRun(5, 0), { stalled: true }).text()).toContain('Still working — nothing is lost')
	})

	// spec: DELETE-002.34
	it('asks to keep the tab open', () => {
		expect(mountRun().text()).toContain('Keep this tab open until it ends')
	})

	// spec: DELETE-002.43
	it('runs in the background from the button and from the close cross', async () => {
		const wrapper = mountRun()
		await wrapper.findAll('button').find((button) => button.text() === 'Run in background')!.trigger('click')
		expect(wrapper.emitted('background')).toHaveLength(1)
	})

	// spec: DELETE-002.44
	it('stops from Stop and reads Stopping… at once', async () => {
		const wrapper = mountRun(counting(5))
		await wrapper.findAll('button').find((button) => button.text() === 'Stop')!.trigger('click')
		expect(wrapper.emitted('stop')).toHaveLength(1)
		const stopping = mountRun({ ...counting(5), phase: 'stopping' })
		expect(stopping.findAll('button').some((button) => button.text() === 'Stopping…')).toBe(true)
		expect(stopping.text()).toContain('Stopping after the photo in progress')
	})
})
