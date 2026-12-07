// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { setLanguage } from '@nextcloud/l10n'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { allMoved, moveFlow } from './move-fixtures.ts'

const pathsOf = (moving: ReturnType<typeof moveFlow>['moving']) => moving.plan.value!.flatMap((picture) => picture.files.map(({ path }) => path))
const noRecent = { recent: [] as string[] }

describe('useMoveFlow: the patterns per move', () => {
	// spec: MOVE-004.25
	it('splits the stored template, follows the presets and saves the joined template once a file moved', async () => {
		const { moving, pair, settings } = moveFlow(allMoved(), { template: '{name}.{ext}', ...noRecent })
		settings.value = { ...settings.value, moveJobCodes: ['Zoo'] }
		moving.open([pair])
		expect(moving.template.folder.value).toBe('')
		expect(moving.template.file.value).toBe('{name}.{ext}')
		expect(moving.template.folderChosen.value).toBe('none')
		expect(moving.template.fileChosen.value).toBe('keep-names')
		expect(moving.template.remember.value).toBe(true)

		moving.template.chooseFolder('job')
		moving.template.chooseFile('job-sequence')
		moving.choose('/Out')
		await flushPromises()

		expect(moving.template.folderChosen.value).toBe('job')
		expect(pathsOf(moving)).toEqual(['/Out/Zoo/Zoo_001_1.JPG', '/Out/Zoo/Zoo_001_1.CR3'])
		moving.go(3)
		await moving.confirm()
		expect(settings.value.moveTemplate).toBe('{job}/{job}_{seq:3}_{number}.{ext}')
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
		const { moving, pair, settings } = moveFlow(allMoved(), { template: '{name}.{ext}', ...noRecent })
		moving.open([pair])
		moving.template.chooseFolder('year-month-job')
		moving.template.remember.value = false
		moving.jobCode.type('Zoo')
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()

		expect(settings.value.moveTemplate).toBe('{name}.{ext}')
		expect(settings.value.moveRecent[0]).toBe('/Out')
	})

	// spec: MOVE-004.26
	it('edits a custom file pattern, puts a token at the caret or before .{ext}, and refuses an invalid one', async () => {
		const { moving, pair, sent } = moveFlow(allMoved(), { template: '{name}.{ext}', ...noRecent })
		moving.open([pair])
		moving.template.customFile()
		expect(moving.template.fileChosen.value).toBe('custom')

		expect(moving.template.insertFile('{number}', 6)).toBe(14)
		expect(moving.template.file.value).toBe('{name}{number}.{ext}')
		moving.template.insertFile('_', 20)
		expect(moving.template.file.value).toBe('{name}{number}_.{ext}')

		moving.template.typeFile('{nope}.{ext}')
		moving.choose('/Out')
		await flushPromises()
		expect(moving.template.template.value).toBeNull()
		expect(moving.template.fileProblem.value).toEqual({ problem: 'unknown-token', column: 1 })
		expect(moving.named.value).toEqual([])
		expect(moving.ready.value).toBe(false)
		await moving.confirm()
		expect(sent).toEqual([])
		expect(moving.step.value).toBe(2)
		expect(moving.notice.value).toBe('file')
	})

	// spec: MOVE-004.26
	it('edits the folder pattern with tokens at the caret and says its problem', () => {
		const { moving, pair } = moveFlow(allMoved(), { template: '{job}/{name}.{ext}', ...noRecent })
		moving.open([pair])

		expect(moving.template.insertFolder('{date:%Y}/', 0)).toBe(10)
		expect(moving.template.folder.value).toBe('{date:%Y}/{job}')
		expect(moving.template.folderChosen.value).toBe('custom')
		moving.template.typeFolder('{job}/')

		expect(moving.template.folderProblem.value).toEqual({ problem: 'empty-folder', column: 6 })
		expect(moving.template.fileProblem.value).toBeNull()
	})

	// spec: MOVE-005.5
	it('adds {job} before .{ext} of the file pattern and shows the sanitised job code', () => {
		const { moving, pair } = moveFlow(allMoved(), { template: '{name}.{ext}', ...noRecent })
		moving.open([pair])
		moving.jobCode.type('Hochzeit Müller')

		expect(moving.jobCode.needed.value).toBe(false)
		expect(moving.jobCode.sanitised.value).toBe('Hochzeit-Mueller')
		moving.template.addJob()
		expect(moving.template.file.value).toBe('{name}_{job}.{ext}')
		expect(moving.jobCode.needed.value).toBe(true)
	})
})

describe('useMoveFlow: probing again', () => {
	// spec: MOVE-004.28
	it('probes the new folders when the job code changes and waits for the answer', async () => {
		const { moving, pair, probed, settings } = moveFlow(allMoved(), { template: '{job}/{name}.{ext}', held: ['B/IMG_1.JPG'], ...noRecent })
		settings.value = { ...settings.value, moveJobCodes: ['A'] }
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()
		expect(probed).toEqual([['/Out/A', '/Out']])
		moving.setChoice(pair, 'skip')

		moving.jobCode.type('B')
		await Promise.resolve()
		expect(moving.probing.value).toBe(true)
		expect(moving.ready.value).toBe(false)
		await flushPromises()

		expect(probed).toEqual([['/Out/A', '/Out'], ['/Out/B', '/Out']])
		expect(moving.probing.value).toBe(false)
		expect(moving.plan.value!.map((picture) => picture.sent)).toEqual([false])
	})

	// spec: MOVE-004.28
	it('does not probe while the job code the patterns need is empty, nor again for the same folders', async () => {
		const { moving, pair, probed, settings } = moveFlow(allMoved(), { template: '{job}/{job}_{name}.{ext}', ...noRecent })
		settings.value = { ...settings.value, moveJobCodes: [] }
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()
		expect(probed).toEqual([])
		expect(moving.plan.value).toBeNull()

		moving.jobCode.type('A')
		await flushPromises()
		moving.jobCode.type('A ')
		await flushPromises()

		expect(probed).toEqual([['/Out/A', '/Out']])
		expect(pathsOf(moving)).toEqual(['/Out/A/A_IMG_1.JPG', '/Out/A/A_IMG_1.CR3'])
	})
})
