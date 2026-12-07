// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TemplatePreview } from '../../../../src/logic/name-template/preview.ts'

import { describe, expect, it } from 'vitest'
import { parseNameTemplate } from '../../../../src/logic/name-template/parse.ts'
import { DEFAULT_NAME_TEMPLATE, NAME_TEMPLATE_PRESETS, presetOf } from '../../../../src/logic/name-template/presets.ts'
import { SAMPLE_PICTURES, templatePreview } from '../../../../src/logic/name-template/preview.ts'

/** The rows of a valid preview, without their samples. */
function rows(preview: TemplatePreview) {
	if (!preview.ok) {
		throw new Error(`refused: ${preview.problem}`)
	}
	return preview.rows.map(({ sample: _sample, ...row }) => row)
}

const plain = { suffix: null, fileTime: false, unknownCamera: false, numberFallback: false }

describe('NAME_TEMPLATE_PRESETS', () => {
	// spec: SETTINGS-001.17
	it('offers the five presets of 05-name-templates.md, the default first, each valid', () => {
		expect(NAME_TEMPLATE_PRESETS).toEqual([
			{ preset: 'by-day-and-job', template: DEFAULT_NAME_TEMPLATE },
			{ preset: 'by-job', template: '{job}/{date:%Y%m%d}_{job}_{number}.{ext}' },
			{ preset: 'by-day', template: '{date:%Y}/{date:%Y-%m-%d}/{date:%H%M%S}_{camera}_{name}.{ext}' },
			{ preset: 'job-and-number', template: '{job}/{job}_{seq:3}_{number}.{ext}' },
			{ preset: 'keep-names', template: '{name}.{ext}' },
		])
		expect(DEFAULT_NAME_TEMPLATE).toBe('{date:%Y}/{date:%Y-%m-%d}_{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}')
		expect(NAME_TEMPLATE_PRESETS.every(({ template }) => parseNameTemplate(template).ok)).toBe(true)
	})

	// spec: SETTINGS-001.17
	it('finds the preset of a template, none for the user\'s own', () => {
		expect(presetOf('{name}.{ext}')).toBe('keep-names')
		expect(presetOf(DEFAULT_NAME_TEMPLATE)).toBe('by-day-and-job')
		expect(presetOf('{date:%Y}/{date:%Y-%m-%d}/{date:%Y%m%d-%H%M%S}_{camera}_{name}.{ext}')).toBeNull()
		expect(presetOf('{name:lower}.{ext}')).toBeNull()
	})
})

describe('templatePreview', () => {
	// spec: SETTINGS-001.19, MOVE-001.10
	it('renders the default on the 5 samples, suffixing the same second and number, falling back to the sequence', () => {
		const preview = templatePreview(DEFAULT_NAME_TEMPLATE, 'en')
		const day = '2026/2026-11-09_Job'

		expect(SAMPLE_PICTURES).toHaveLength(5)
		expect(rows(preview)).toEqual([
			{ ...plain, paths: [`${day}/20261109-143205_Job_1234.JPG`, `${day}/20261109-143205_Job_1234.RAF`] },
			{ ...plain, paths: [`${day}/20261109-143205_Job_1234-2.JPG`, `${day}/20261109-143205_Job_1234-2.RAF`], suffix: 2 },
			{ ...plain, paths: [`${day}/20261109-143205_Job_0042.JPG`, `${day}/20261109-143205_Job_0042.DNG`] },
			{ ...plain, paths: [`${day}/20261109-091500_Job_0815.NEF`, `${day}/20261109-091500_Job_0815.NEF.xmp`] },
			{ ...plain, paths: [`${day}/20261109-180241_Job_5.jpg`], fileTime: true, numberFallback: true },
		])
		expect(preview).toMatchObject({ collisions: 1 })
	})

	// spec: SETTINGS-001.19
	it('marks a missing camera as unknown on the old by-day template', () => {
		const preview = rows(templatePreview('{date:%Y}/{date:%Y-%m-%d}/{date:%H%M%S}_{camera}_{name}.{ext}', 'en'))

		expect(preview[2]).toEqual({ ...plain, paths: ['2026/2026-11-09/143205_iPhone-15-Pro_IMG_0042.JPG', '2026/2026-11-09/143205_iPhone-15-Pro_IMG_0042.DNG'] })
		expect(preview[4]).toEqual({ ...plain, paths: ['2026/2026-11-09/180241_unknown_Uebersicht-Maerz.jpg'], fileTime: true, unknownCamera: true })
	})

	// spec: MOVE-005.4
	it('renders the job code as Job on every sample', () => {
		const preview = templatePreview('{job:upper}/{job}_{name}.{ext}', 'en')

		expect(rows(preview).map((row) => row.paths[0])).toEqual(['JOB/Job_DSCF1234.JPG', 'JOB/Job_DSCF1234-2.JPG', 'JOB/Job_IMG_0042.JPG', 'JOB/Job_DSC_0815.NEF', 'JOB/Job_Uebersicht-Maerz.jpg'])
	})

	// spec: SETTINGS-001.19
	it('suffixes a collision as one move would and counts it', () => {
		const preview = templatePreview('{name}.{ext}', 'en')

		expect(rows(preview)).toEqual([
			{ ...plain, paths: ['DSCF1234.JPG', 'DSCF1234.RAF'] },
			{ ...plain, paths: ['DSCF1234-2.JPG', 'DSCF1234-2.RAF'], suffix: 2 },
			{ ...plain, paths: ['IMG_0042.JPG', 'IMG_0042.DNG'] },
			{ ...plain, paths: ['DSC_0815.NEF', 'DSC_0815.NEF.xmp'] },
			{ ...plain, paths: ['Uebersicht-Maerz.jpg'] },
		])
		expect(preview).toMatchObject({ collisions: 1 })
	})

	// spec: SETTINGS-001.19
	it('marks a missing make as an unknown camera, and a sample without digits as numbered by the sequence', () => {
		const preview = rows(templatePreview('{make}_{number}.{ext}', 'en'))

		expect(preview[0]).toEqual({ ...plain, paths: ['FUJIFILM_1234.JPG', 'FUJIFILM_1234.RAF'] })
		expect(preview[4]).toEqual({ ...plain, paths: ['unknown_5.jpg'], unknownCamera: true, numberFallback: true })
	})

	// spec: SETTINGS-001.18
	it('refuses an invalid template with its problem and column', () => {
		expect(templatePreview('{name} .{ext}', 'en')).toEqual({ ok: false, problem: 'whitespace', column: 7 })
	})
})
