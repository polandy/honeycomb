// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { DEFAULT_NAME_TEMPLATE } from '../../../../src/logic/name-template/presets.ts'
import { checkPatterns, FILE_PRESETS, filePresetOf, FOLDER_PRESETS, folderPresetOf, joinTemplate, splitTemplate } from '../../../../src/logic/name-template/patterns.ts'

describe('splitTemplate and joinTemplate', () => {
	// spec: MOVE-004.25
	it('splits at the last / into the folder and the file pattern', () => {
		expect(splitTemplate('{date:%Y}/{job}/{name}.{ext}')).toEqual({ folder: '{date:%Y}/{job}', file: '{name}.{ext}' })
		expect(splitTemplate('{name}.{ext}')).toEqual({ folder: '', file: '{name}.{ext}' })
		expect(splitTemplate('')).toEqual({ folder: '', file: '' })
	})

	// spec: MOVE-004.25
	it('joins them back, without a / when the folder pattern is empty', () => {
		expect(joinTemplate('{date:%Y}/{job}', '{name}.{ext}')).toBe('{date:%Y}/{job}/{name}.{ext}')
		expect(joinTemplate('', '{name}.{ext}')).toBe('{name}.{ext}')
	})
})

describe('the presets', () => {
	// spec: MOVE-004.25
	it('make the default template from the first folder and the first file preset', () => {
		expect(joinTemplate(FOLDER_PRESETS[0]!.pattern, FILE_PRESETS[0]!.pattern)).toBe(DEFAULT_NAME_TEMPLATE)
		expect(FOLDER_PRESETS.map((each) => each.preset)).toEqual(['year-day-job', 'year-month-job', 'job', 'none'])
		expect(FILE_PRESETS.map((each) => each.preset)).toEqual(['date-time-job-number', 'keep-names', 'job-sequence'])
	})

	// spec: MOVE-004.25
	it('are each valid', () => {
		for (const folder of FOLDER_PRESETS) {
			for (const file of FILE_PRESETS) {
				expect(checkPatterns(folder.pattern, file.pattern).template).not.toBeNull()
			}
		}
	})

	// spec: MOVE-004.25
	it('are found by their pattern, else custom', () => {
		expect(folderPresetOf('{date:%Y}/{date:%m}/{job}')).toBe('year-month-job')
		expect(folderPresetOf('')).toBe('none')
		expect(folderPresetOf('{job}/x')).toBe('custom')
		expect(filePresetOf('{name}.{ext}')).toBe('keep-names')
		expect(filePresetOf('{name}_{job}.{ext}')).toBe('custom')
	})
})

describe('checkPatterns', () => {
	// spec: MOVE-004.26
	it('gives the joined template and whether a pattern uses the job code', () => {
		const checked = checkPatterns('{job}', '{name}.{ext}')

		expect(checked.template?.folders).toHaveLength(1)
		expect(checked.folder).toBeNull()
		expect(checked.file).toBeNull()
		expect(checked.usesJob).toBe(true)
		expect(checkPatterns('', '{name}.{ext}').usesJob).toBe(false)
		expect(checkPatterns('', '{name}_{job}.{ext}').usesJob).toBe(true)
	})

	// spec: MOVE-004.26
	it('places a folder problem at its column in the folder pattern', () => {
		const checked = checkPatterns('{date:%Y}/{bad}', '{name}.{ext}')

		expect(checked.template).toBeNull()
		expect(checked.folder).toEqual({ problem: 'unknown-token', column: 11 })
		expect(checked.file).toBeNull()
		expect(checkPatterns('/x', '{name}.{ext}').folder).toEqual({ problem: 'leading-slash', column: 1 })
		expect(checkPatterns('x/', '{name}.{ext}').folder).toEqual({ problem: 'empty-folder', column: 2 })
	})

	// spec: MOVE-004.26
	it('places a file problem at its column in the file pattern, a / first', () => {
		expect(checkPatterns('{job}', '{name}.jpg').file).toEqual({ problem: 'no-extension', column: 11 })
		expect(checkPatterns('{job}', 'a/{name}.{ext}').file).toEqual({ problem: 'slash-in-name', column: 2 })
		expect(checkPatterns('{job}', 'a/{name}.{ext}').template).toBeNull()
	})

	// spec: MOVE-004.26
	it('still knows the job code from the valid pattern when the other is invalid', () => {
		expect(checkPatterns('{job}', '{bad}.{ext}').usesJob).toBe(true)
		expect(checkPatterns('{bad}', '{job}.{ext}').usesJob).toBe(true)
		expect(checkPatterns('{bad}', '{name}.{ext}').usesJob).toBe(false)
	})
})
