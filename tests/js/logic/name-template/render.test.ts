// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { renderedPath, renderPicture } from '../../../../src/logic/name-template/render.ts'
import { sanitiseValue } from '../../../../src/logic/name-template/sanitise.ts'
import { factsOf, filesOf, templateOf, vectors } from './vectors.ts'

const NO_JOB = { jobCode: '', sequence: 1 }

describe('sanitiseValue', () => {
	// spec: MOVE-001.11
	it.each(vectors.sanitise)('turns "$value" into "$sanitised"', ({ value, sanitised }) => {
		expect(sanitiseValue(value)).toBe(sanitised)
	})
})

describe('renderPicture', () => {
	// spec: MOVE-001.7, MOVE-001.8, MOVE-001.9, MOVE-001.10, MOVE-001.12, MOVE-001.13, MOVE-001.18
	it.each(vectors.render)('renders $name', (vector) => {
		const move = { jobCode: 'jobCode' in vector ? vector.jobCode : '', sequence: 'sequence' in vector ? vector.sequence : 1 }
		const rendered = renderPicture(templateOf(vector.template), factsOf(vector.picture), filesOf(vector.files), move)

		expect(rendered.files.map((file) => renderedPath(file, null))).toEqual(vector.paths)
		expect(rendered.numberFallback).toBe('numberFallback' in vector)
	})

	// spec: MOVE-001.10
	it('takes the trailing digits over the sequence and marks no fallback', () => {
		const rendered = renderPicture(templateOf('{number}.{ext}'), factsOf({ baseName: 'IMG_0007' }), filesOf(['JPG']), { jobCode: '', sequence: 3 })

		expect(rendered.files.map((file) => renderedPath(file, null))).toEqual(['0007.JPG'])
		expect(rendered.numberFallback).toBe(false)
	})

	// spec: MOVE-001.10
	it('marks no fallback for a name without digits when the template has no {number}', () => {
		expect(renderPicture(templateOf('{name}.{ext}'), factsOf({ baseName: 'Scan' }), filesOf(['JPG']), { jobCode: '', sequence: 3 }).numberFallback).toBe(false)
	})

	// spec: MOVE-001.18
	it('splits the new name into the job code\'s parts and the rest, and names the rendered folders', () => {
		const rendered = renderPicture(templateOf('{date:%Y}/{job}/{date:%Y}_{job:lower}_{number}.{ext}'), factsOf({}), filesOf([{ extension: 'RAF', subfolder: 'RAW' }]), { jobCode: 'Zoo', sequence: 1 })

		expect(rendered.folder).toBe('2026/Zoo')
		expect(rendered.name).toEqual([{ text: '2026_', job: false }, { text: 'zoo', job: true }, { text: '_1234', job: false }])
		expect(rendered.path).toEqual([{ text: '2026/', job: false }, { text: 'Zoo', job: true }, { text: '/2026_', job: false }, { text: 'zoo', job: true }, { text: '_1234', job: false }])
	})

	// spec: MOVE-001.18
	it('has no name parts for a picture without files', () => {
		expect(renderPicture(templateOf('{job}_{name}.{ext}'), factsOf({}), [], { jobCode: 'Zoo', sequence: 1 })).toEqual({ files: [], folder: '', name: [], path: [], numberFallback: false })
	})

	// spec: MOVE-001.13
	it('keeps the file name apart from the final extension, so a suffix can go between them', () => {
		const rendered = renderPicture(templateOf('{date:%Y}/{name}.{ext}'), factsOf({}), filesOf(['NEF.xmp']), NO_JOB)

		expect(rendered.files).toEqual([{ folder: '2026', name: 'DSCF1234', extension: 'NEF.xmp' }])
	})

	// spec: MOVE-005.4
	it.each([
		['{job}', 'Hochzeit-Mueller'],
		['{job:lower}', 'hochzeit-mueller'],
		['{job:upper}', 'HOCHZEIT-MUELLER'],
	])('renders %s on every file of the picture as %s, sanitised', (token, value) => {
		const rendered = renderPicture(templateOf(`${token}/${token}_{name}.{ext}`), factsOf({}), filesOf(['JPG', 'RAF', 'RAF.xmp']), { jobCode: ' Hochzeit Müller ', sequence: 1 })

		expect(rendered.files.map((file) => renderedPath(file, null))).toEqual(['JPG', 'RAF', 'RAF.xmp'].map((extension) => `${value}/${value}_DSCF1234.${extension}`))
	})

	// spec: MOVE-001.16
	it('puts a darktable duplicate\'s number after the new name and its collision suffix', () => {
		const rendered = renderPicture(templateOf('R{number}.{ext}'), factsOf({}), [{ extension: 'NEF', subfolder: null }, { extension: 'NEF.xmp', subfolder: null, duplicate: '_01' }], NO_JOB)

		expect(rendered.files.map((file) => renderedPath(file, null))).toEqual(['R1234.NEF', 'R1234_01.NEF.xmp'])
		expect(rendered.files.map((file) => renderedPath(file, 2))).toEqual(['R1234-2.NEF', 'R1234-2_01.NEF.xmp'])
	})

	it('refuses a time outside the range of a date instead of rendering NaN', () => {
		expect(() => renderPicture(templateOf('{date:%Y}/{name}.{ext}'), factsOf({ captureTime: 1e16 }), filesOf(['RAF']), NO_JOB)).toThrow(RangeError)
	})

	it('renders every valid vector template for a picture with every fact', () => {
		for (const template of vectors.valid) {
			expect(renderPicture(templateOf(template), factsOf({}), filesOf(['RAF']), NO_JOB).files).toHaveLength(1)
		}
	})
})

describe('renderedPath', () => {
	// spec: MOVE-001.14
	it.each([
		[null, '2026/DSCF1234.NEF.xmp'],
		[2, '2026/DSCF1234-2.NEF.xmp'],
	])('puts suffix %s before the final extension', (suffix, path) => {
		expect(renderedPath({ folder: '2026', name: 'DSCF1234', extension: 'NEF.xmp' }, suffix)).toBe(path)
	})

	it('leaves out the folder at the target folder itself', () => {
		expect(renderedPath({ folder: '', name: 'DSCF1234', extension: 'RAF' }, null)).toBe('DSCF1234.RAF')
	})
})
