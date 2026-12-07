// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NameTemplate, TemplateProblem } from './parse.ts'

import { usesJobCode } from '../job-codes.ts'
import { parseNameTemplate } from './parse.ts'

/** A folder preset of the move dialog's *Destination*. */
export type FolderPreset = 'year-day-job' | 'year-month-job' | 'job' | 'none'

/** A file preset of the move dialog's *New names*. */
export type FilePreset = 'date-time-job-number' | 'keep-names' | 'job-sequence'

/** Why a pattern is refused: a template problem, or a `/` in the file pattern. */
export type PatternProblem = TemplateProblem | 'slash-in-name'

/** A pattern's first problem and its column (from 1) in that pattern. */
export interface PatternRefusal {
	readonly problem: PatternProblem
	readonly column: number
}

/** Both patterns checked: the joined template when both are valid, each one's problem, and whether a valid one uses `{job}`. */
export interface CheckedPatterns {
	readonly template: NameTemplate | null
	readonly folder: PatternRefusal | null
	readonly file: PatternRefusal | null
	readonly usesJob: boolean
}

/** The folder presets in the order they are offered; the first two with the first file preset make the default template. */
export const FOLDER_PRESETS: readonly { readonly preset: FolderPreset, readonly pattern: string }[] = [
	{ preset: 'year-day-job', pattern: '{date:%Y}/{date:%Y-%m-%d}_{job}' },
	{ preset: 'year-month-job', pattern: '{date:%Y}/{date:%m}/{job}' },
	{ preset: 'job', pattern: '{job}' },
	{ preset: 'none', pattern: '' },
]

/** The file presets in the order they are offered. */
export const FILE_PRESETS: readonly { readonly preset: FilePreset, readonly pattern: string }[] = [
	{ preset: 'date-time-job-number', pattern: '{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}' },
	{ preset: 'keep-names', pattern: '{name}.{ext}' },
	{ preset: 'job-sequence', pattern: '{job}_{seq:3}_{number}.{ext}' },
]

/** A file pattern that stands in for the file name while the folder pattern is checked alone. */
const PLACEHOLDER_FILE = 'x.{ext}'

/** The template's folder pattern, everything before its last `/`, and its file pattern, the rest (MOVE-004.25). */
export function splitTemplate(text: string): { folder: string, file: string } {
	const slash = text.lastIndexOf('/')
	return slash < 0 ? { folder: '', file: text } : { folder: text.slice(0, slash), file: text.slice(slash + 1) }
}

/** The template of the two patterns. */
export function joinTemplate(folder: string, file: string): string {
	return folder === '' ? file : `${folder}/${file}`
}

/** The folder preset whose pattern this is, else `custom`. */
export function folderPresetOf(pattern: string): FolderPreset | 'custom' {
	return FOLDER_PRESETS.find((each) => each.pattern === pattern)?.preset ?? 'custom'
}

/** The file preset whose pattern this is, else `custom`. */
export function filePresetOf(pattern: string): FilePreset | 'custom' {
	return FILE_PRESETS.find((each) => each.pattern === pattern)?.preset ?? 'custom'
}

/** Checks both patterns, each problem at its column in its own pattern (MOVE-004.26). */
export function checkPatterns(folder: string, file: string): CheckedPatterns {
	const folderCheck = folder === '' ? null : parseNameTemplate(joinTemplate(folder, PLACEHOLDER_FILE))
	const folderProblem = folderCheck === null || folderCheck.ok ? null : { problem: folderCheck.problem, column: Math.min(folderCheck.column, folder.length) }
	const slash = file.indexOf('/')
	const fileCheck = slash < 0 ? parseNameTemplate(file) : null
	const fileProblem: PatternRefusal | null = fileCheck === null
		? { problem: 'slash-in-name', column: slash + 1 }
		: fileCheck.ok ? null : { problem: fileCheck.problem, column: fileCheck.column }
	const joined = folderProblem === null && fileProblem === null ? parseNameTemplate(joinTemplate(folder, file)) : null
	const usesJob = [folderProblem === null ? folderCheck : null, fileCheck].some((each) => each !== null && each.ok && usesJobCode(each.template))
	return { template: joined !== null && joined.ok ? joined.template : null, folder: folderProblem, file: fileProblem, usesJob }
}
