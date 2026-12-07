// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/shared/logger.ts'
import { allMoved, moveFlow } from './move-fixtures.ts'

afterEach(() => vi.restoreAllMocks())

const PROTECTED = Object.assign(new Error('Forbidden'), { response: { status: 403, data: { error: 'protected' } } })

describe('useMoveFlow: the steps', () => {
	// spec: MOVE-004.34
	it('opens on Destination with the last recent target chosen and probed', async () => {
		const { moving, pair, probed } = moveFlow(allMoved(), { recent: ['/Old', '/Fav'] })
		moving.open([pair])
		await flushPromises()

		expect(moving.step.value).toBe(1)
		expect(moving.target.value).toBe('/Old')
		expect(probed).toEqual([['/Old']])
		moving.next()
		expect(moving.step.value).toBe(2)
		expect(moving.notice.value).toBeNull()
	})

	// spec: MOVE-004.34
	it('chooses nothing when the last recent target is in the open folder set or there is none', () => {
		const open = moveFlow(allMoved(), { recent: ['/Trip', '/Out'] })
		open.moving.open([open.pair])
		expect(open.moving.target.value).toBeNull()
		open.moving.next()
		expect(open.moving.step.value).toBe(1)
		expect(open.moving.notice.value).toBe('target')

		const none = moveFlow(allMoved(), { recent: [] })
		none.moving.open([none.pair])
		expect(none.moving.target.value).toBeNull()
	})

	// spec: MOVE-004.30
	it('names the first missing input, opens its step and clears the line once it is given', async () => {
		const { moving, pair, settings, sent } = moveFlow(allMoved(), { template: '{job}/{name}.{ext}', recent: [] })
		settings.value = { ...settings.value, moveJobCodes: [] }
		moving.open([pair])
		moving.template.typeFile('{name}.jpg')
		expect(moving.notice.value).toBeNull()

		await moving.confirm()
		expect(sent).toEqual([])
		expect(moving.step.value).toBe(1)
		expect(moving.notice.value).toBe('target')
		expect(moving.jobCode.missing.value).toBe(true)

		moving.choose('/Out')
		expect(moving.notice.value).toBe('job')
		moving.jobCode.type('A')
		expect(moving.notice.value).toBe('file')
		moving.next()
		expect(moving.step.value).toBe(2)
		moving.next()
		expect(moving.step.value).toBe(2)
		expect(moving.notice.value).toBe('file')
		moving.template.chooseFile('keep-names')
		expect(moving.notice.value).toBeNull()
	})

	// spec: MOVE-004.24
	it('goes back one step and to any step without naming what is missing', async () => {
		const { moving, pair } = moveFlow(allMoved(), { recent: ['/Old'] })
		moving.open([pair])
		moving.go(3)
		expect(moving.step.value).toBe(3)
		expect(moving.notice.value).toBeNull()

		moving.back()
		expect(moving.step.value).toBe(2)
		moving.go(1)
		expect(moving.step.value).toBe(1)
		expect(moving.target.value).toBe('/Old')
	})

	// spec: MOVE-004.36
	it('opens New names filtered to the pictures not moved', () => {
		const { moving, pair } = moveFlow(allMoved(), { recent: ['/Old'] })
		moving.open([pair])
		moving.go(3)

		moving.showFiltered('not-moved')

		expect(moving.step.value).toBe(2)
		expect(moving.filter.value).toBe('not-moved')
	})

	// spec: MOVE-004.3
	it('keeps the target and its choices when its chip is chosen again', async () => {
		const { moving, pair, probed } = moveFlow(allMoved(), { recent: ['/Old'], held: ['IMG_1.JPG'] })
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()
		moving.setChoice(pair, 'skip')

		moving.choose('/Out')
		await flushPromises()

		expect(probed).toEqual([['/Old'], ['/Out']])
		expect(moving.plan.value!.map((picture) => picture.sent)).toEqual([false])
	})
})

describe('useMoveFlow: the breadcrumb', () => {
	// spec: MOVE-004.35
	it('tags the subfolders of the first photo once the target and its folders are probed', async () => {
		const { moving, pair, settings } = moveFlow(allMoved(), { template: '{job}/{date:%Y}/{name}.{ext}', recent: [], held: ['A', 'A/x.txt'] })
		settings.value = { ...settings.value, moveJobCodes: ['A'] }
		moving.open([pair])
		moving.choose('/Out')
		expect(moving.landing.value.map((segment) => segment.state)).toEqual(['chosen', null, null])
		await flushPromises()

		expect(moving.landing.value).toEqual([{ name: 'Out', state: 'chosen' }, { name: 'A', state: 'exists' }, { name: '1970', state: 'new' }])
		expect(moving.firstName.value.map((segment) => segment.text).join('')).toBe('IMG_1')
	})
})

describe('useMoveFlow: failures while sending', () => {
	// spec: MOVE-004.37
	it('shows the sending view while the requests run and leaves it when the server fails mid-send', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		let calls = 0
		const { moving, pair, single, errors, pictures } = moveFlow(async (request) => {
			calls++
			if (calls === 2) {
				throw new Error('boom')
			}
			return allMoved()(request)
		}, { recent: ['/Out'], chunks: { pictures: 1, files: 500 } })
		moving.open([pair, single])
		await flushPromises()

		const running = moving.confirm()
		expect(moving.busy.value).toBe(true)
		await running

		expect(moving.busy.value).toBe(false)
		expect(moving.progress.value).toBeNull()
		expect(moving.report.value!.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'failed']])
		expect(pictures.value.map((picture) => picture.baseName)).toEqual(['IMG_2', 'sunset'])
		expect(errors).toEqual(['Moved 2 files to Out · 1 failed'])
	})

	// spec: MOVE-004.32
	it('closes the dialog and names the switch when the move answers protected', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { moving, pair, errors, sent } = moveFlow(async () => {
			throw PROTECTED
		}, { recent: ['/Out'] })
		moving.open([pair])
		await flushPromises()

		await moving.confirm()

		expect(sent).toHaveLength(1)
		expect(moving.pictures.value).toBeNull()
		expect(moving.busy.value).toBe(false)
		expect(errors).toEqual(['Deleting and moving is turned off by the administrator.'])
	})
})
