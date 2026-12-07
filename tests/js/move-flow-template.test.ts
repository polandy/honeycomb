// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { setLanguage } from '@nextcloud/l10n'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { allMoved, moveFlow } from './move-fixtures.ts'

const pathsOf = (moving: ReturnType<typeof moveFlow>['moving']) => moving.plan.value!.flatMap((picture) => picture.files.map(({ path }) => path))

describe('useMoveFlow: the name template per move', () => {
	// spec: MOVE-004.25
	it('starts with the stored template, follows a preset and saves it once a file moved', async () => {
		const { moving, pair, settings } = moveFlow(allMoved(), { template: '{name}.{ext}' })
		settings.value = { ...settings.value, moveJobCodes: ['Zoo'] }
		moving.open([pair])
		expect(moving.template.text.value).toBe('{name}.{ext}')
		expect(moving.template.chosen.value).toBe('keep-names')
		expect(moving.template.remember.value).toBe(true)

		moving.template.choose('by-job')
		moving.choose('/Out')
		await flushPromises()

		expect(moving.template.chosen.value).toBe('by-job')
		expect(pathsOf(moving)).toEqual(['/Out/Zoo/19700101_Zoo_1.JPG', '/Out/Zoo/19700101_Zoo_1.CR3'])
		await moving.confirm()
		expect(settings.value.moveTemplate).toBe('{job}/{date:%Y%m%d}_{job}_{number}.{ext}')
	})

	// spec: MOVE-001.19
	it('names the month in the user\'s language', async () => {
		setLanguage('de')
		try {
			const { moving, pair } = moveFlow(allMoved(), { template: '{date:%B}/{name}.{ext}' })
			moving.open([pair])
			moving.choose('/Out')
			await flushPromises()

			expect(pathsOf(moving)[0]).toMatch(/^\/Out\/Januar\//)
		} finally {
			setLanguage('en')
		}
	})

	// spec: MOVE-004.25
	it('leaves the setting as it was with Remember off', async () => {
		const { moving, pair, settings } = moveFlow(allMoved(), { template: '{name}.{ext}' })
		moving.open([pair])
		moving.template.choose('by-day')
		moving.template.remember.value = false
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()

		expect(settings.value.moveTemplate).toBe('{name}.{ext}')
		expect(settings.value.moveRecent[0]).toBe('/Out')
	})

	// spec: MOVE-004.26
	it('edits a custom template, puts a token at the caret or before .{ext}, and refuses an invalid one', async () => {
		const { moving, pair, sent } = moveFlow(allMoved(), { template: '{name}.{ext}' })
		moving.open([pair])
		moving.template.custom()
		expect(moving.template.chosen.value).toBe('custom')

		expect(moving.template.insert('{number}', 6)).toBe(14)
		expect(moving.template.text.value).toBe('{name}{number}.{ext}')
		moving.template.insert('_', 20)
		expect(moving.template.text.value).toBe('{name}{number}_.{ext}')

		moving.template.type('{nope}.{ext}')
		moving.choose('/Out')
		await flushPromises()
		expect(moving.template.template.value).toBeNull()
		expect(moving.template.problem.value).toEqual({ problem: 'unknown-token', column: 1 })
		expect(moving.named.value).toEqual([])
		expect(moving.ready.value).toBe(false)
		await moving.confirm()
		expect(sent).toEqual([])
	})

	// spec: MOVE-005.5
	it('adds {job} before .{ext} and shows the sanitised job code', () => {
		const { moving, pair } = moveFlow(allMoved(), { template: '{name}.{ext}' })
		moving.open([pair])
		moving.job.type('Hochzeit Müller')

		expect(moving.job.needed.value).toBe(false)
		expect(moving.job.sanitised.value).toBe('Hochzeit-Mueller')
		moving.template.addJob()
		expect(moving.template.text.value).toBe('{name}_{job}.{ext}')
		expect(moving.job.needed.value).toBe(true)
	})
})

describe('useMoveFlow: probing again', () => {
	// spec: MOVE-004.28
	it('probes the new folders when the job code changes and waits for the answer', async () => {
		const { moving, pair, probed, settings } = moveFlow(allMoved(), { template: '{job}/{name}.{ext}', held: ['B/IMG_1.JPG'] })
		settings.value = { ...settings.value, moveJobCodes: ['A'] }
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()
		expect(probed).toEqual([['/Out/A']])
		moving.setChoice(pair, 'skip')

		moving.job.type('B')
		await Promise.resolve()
		expect(moving.probing.value).toBe(true)
		expect(moving.ready.value).toBe(false)
		await flushPromises()

		expect(probed).toEqual([['/Out/A'], ['/Out/B']])
		expect(moving.probing.value).toBe(false)
		expect(moving.plan.value!.map((picture) => picture.sent)).toEqual([false])
	})

	// spec: MOVE-004.28
	it('does not probe while the job code the template needs is empty, nor again for the same folders', async () => {
		const { moving, pair, probed, settings } = moveFlow(allMoved(), { template: '{job}/{job}_{name}.{ext}' })
		settings.value = { ...settings.value, moveJobCodes: [] }
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()
		expect(probed).toEqual([])
		expect(moving.plan.value).toBeNull()

		moving.job.type('A')
		await flushPromises()
		moving.job.type('A ')
		await flushPromises()

		expect(probed).toEqual([['/Out/A']])
		expect(pathsOf(moving)).toEqual(['/Out/A/A_IMG_1.JPG', '/Out/A/A_IMG_1.CR3'])
	})
})
