// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TemplatePart, TemplateProblem } from './parse.ts'
import type { MemberFile, PictureFacts } from './render.ts'

import { collisionSuffixes } from './collisions.ts'
import { parseNameTemplate } from './parse.ts'
import { renderedPath, renderPicture } from './render.ts'

/** A made-up picture the settings preview the template on. */
export interface SamplePicture {
	readonly facts: PictureFacts
	readonly files: readonly MemberFile[]
}

/** A sample's new paths, its collision suffix and which fallbacks it took. */
export interface PreviewRow {
	readonly sample: SamplePicture
	readonly paths: readonly string[]
	readonly suffix: number | null
	readonly fileTime: boolean
	readonly unknownCamera: boolean
	readonly numberFallback: boolean
}

/** The samples as one move would name them, or the template's first problem. */
export type TemplatePreview
	= | { readonly ok: true, readonly rows: readonly PreviewRow[], readonly collisions: number }
		| { readonly ok: false, readonly problem: TemplateProblem, readonly column: number }

/** What the preview shows for `{job}` (MOVE-005.4). */
const SAMPLE_JOB_CODE = 'Job'
const AT_14_32_05 = 1_794_234_725
const AT_09_15_00 = 1_794_215_700
const AT_18_02_41 = 1_794_247_361

/** A sample's facts; the capture time doubles as the file time. */
function sample(baseName: string, extensions: readonly string[], model: string | null, make: string | null, captureTime: number | null, mtime = captureTime!): SamplePicture {
	return {
		facts: { baseName, captureTime, mtime, mtimeOffsetMinutes: 0, make, model },
		files: extensions.map((extension) => ({ extension, subfolder: null })),
	}
}

/** Two cameras at the same second with the same original name, a phone, a sidecar, and a file without EXIF (2026-11-09). */
export const SAMPLE_PICTURES: readonly SamplePicture[] = [
	sample('DSCF1234', ['JPG', 'RAF'], 'X-T5', 'FUJIFILM', AT_14_32_05),
	sample('DSCF1234', ['JPG', 'RAF'], 'X-H2', 'FUJIFILM', AT_14_32_05),
	sample('IMG_0042', ['JPG', 'DNG'], 'iPhone 15 Pro', 'Apple', AT_14_32_05),
	sample('DSC_0815', ['NEF', 'NEF.xmp'], 'NIKON Z 6_2', 'NIKON CORPORATION', AT_09_15_00),
	sample('Übersicht März', ['jpg'], null, null, null, AT_18_02_41),
]

/** The template rendered on the samples in order, suffixed as one move would (`docs/dev/plan.md` Moving pictures). */
export function templatePreview(text: string, language: string): TemplatePreview {
	const parsed = parseNameTemplate(text)
	if (!parsed.ok) {
		return parsed
	}
	const parts: TemplatePart[] = [...parsed.template.folders.flat(), ...parsed.template.name]
	const uses = (kind: TemplatePart['kind']) => parts.some((part) => part.kind === kind)
	const rendered = SAMPLE_PICTURES.map((each, index) => renderPicture(parsed.template, each.facts, each.files, { jobCode: SAMPLE_JOB_CODE, language, sequence: index + 1 }))
	const suffixes = collisionSuffixes(rendered.map((each) => each.files))
	const rows = SAMPLE_PICTURES.map((each, index): PreviewRow => {
		const picture = rendered[index]!
		const suffix = suffixes[index]!
		return {
			sample: each,
			paths: picture.files.map((file) => renderedPath(file, suffix)),
			suffix,
			fileTime: each.facts.captureTime === null && uses('date'),
			unknownCamera: (each.facts.model === null && uses('camera')) || (each.facts.make === null && uses('make')),
			numberFallback: picture.numberFallback,
		}
	})
	return { ok: true, rows, collisions: suffixes.filter((suffix) => suffix !== null).length }
}
