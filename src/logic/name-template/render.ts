// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LetterCase, NameTemplate, TemplatePart } from './parse.ts'

import { sanitiseValue } from './sanitise.ts'

/** One set of values per picture; times are Unix seconds, the capture time as the camera's clock. */
export interface PictureFacts {
	readonly baseName: string
	readonly captureTime: number | null
	readonly mtime: number
	readonly mtimeOffsetMinutes: number
	readonly make: string | null
	readonly model: string | null
}

/** A file of the picture: its extension as written (`NEF.xmp`), its subfolder in separate-subfolders mode and a darktable duplicate's number (`_01`). */
export interface MemberFile {
	readonly extension: string
	readonly subfolder: string | null
	readonly duplicate?: string
}

/** A file's new folder, name, extension and darktable duplicate number, relative to the target folder. */
export interface RenderedFile {
	readonly folder: string
	readonly name: string
	readonly extension: string
	readonly duplicate?: string
}

/** What one move gives every picture: the job code, the language of month names (BCP 47), and the picture's position in the move from 1. */
export interface MoveValues {
	readonly jobCode: string
	readonly language: string
	readonly sequence: number
}

/** A run of the new name, and whether the job code rendered it. */
export interface NameSegment {
	readonly text: string
	readonly job: boolean
}

/** The parts a render needs: files, target folders, the first file's name and path split at the job code, and whether `{number}` took the sequence. */
export interface RenderedPicture {
	readonly files: readonly RenderedFile[]
	readonly folder: string
	readonly name: readonly NameSegment[]
	readonly path: readonly NameSegment[]
	readonly numberFallback: boolean
}

interface Values {
	readonly facts: PictureFacts
	readonly time: Date
	readonly number: string
	readonly extension: string
	readonly move: MoveValues
}

const UNKNOWN = 'unknown'
const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const MS_PER_DAY = 86_400_000
const TRAILING_DIGITS = /\d+$/
const SLASH: TemplatePart = { kind: 'literal', text: '/' }

/** Renders every file of a picture from the picture's one set of values and the move's (`docs/dev/05-name-templates.md`). */
export function renderPicture(template: NameTemplate, facts: PictureFacts, files: readonly MemberFile[], move: MoveValues): RenderedPicture {
	const digits = TRAILING_DIGITS.exec(facts.baseName)?.[0] ?? null
	const parts = [...template.folders.flat(), ...template.name]
	const seconds = facts.captureTime ?? facts.mtime + facts.mtimeOffsetMinutes * SECONDS_PER_MINUTE
	const time = new Date(seconds * MS_PER_SECOND)
	if (Number.isNaN(time.getTime())) {
		throw new RangeError(`the time ${seconds} of ${facts.baseName} is outside the range of a date`)
	}
	const valuesOf = (extension: string): Values => ({ facts, time, number: digits ?? String(move.sequence), extension, move })
	const folders = (values: Values) => template.folders.map((folder) => renderParts(folder, values))
	const first = files[0]
	return {
		files: files.map((file) => {
			const values = valuesOf(file.extension)
			return {
				folder: [...folders(values), ...(file.subfolder === null ? [] : [file.subfolder])].join('/'),
				name: renderParts(template.name, values),
				extension: cased(tokenValue(file.extension), template.extensionCase),
				...(file.duplicate === undefined ? {} : { duplicate: file.duplicate }),
			}
		}),
		folder: first === undefined ? '' : folders(valuesOf(first.extension)).join('/'),
		name: first === undefined ? [] : nameSegments(template.name, valuesOf(first.extension)),
		path: first === undefined ? [] : nameSegments([...template.folders.flatMap((folder) => [...folder, SLASH]), ...template.name], valuesOf(first.extension)),
		numberFallback: digits === null && parts.some((part) => part.kind === 'number'),
	}
}

/** The file's path relative to the target folder, with the collision suffix and duplicate number before its extension. */
export function renderedPath(file: RenderedFile, suffix: number | null): string {
	const folder = file.folder === '' ? '' : `${file.folder}/`
	return `${folder}${file.name}${suffix === null ? '' : `-${suffix}`}${file.duplicate ?? ''}.${file.extension}`
}

/** The parts rendered and joined. */
function renderParts(parts: readonly TemplatePart[], values: Values): string {
	return parts.map((part) => renderPart(part, values)).join('')
}

/** The parts rendered, adjacent runs of the same kind merged. */
function nameSegments(parts: readonly TemplatePart[], values: Values): NameSegment[] {
	const segments: NameSegment[] = []
	for (const part of parts) {
		const text = renderPart(part, values)
		const job = part.kind === 'job'
		const last = segments.at(-1)
		if (last?.job === job) {
			segments[segments.length - 1] = { text: last.text + text, job }
		} else if (text !== '') {
			segments.push({ text, job })
		}
	}
	return segments
}

/** One part's text for one file. */
function renderPart(part: TemplatePart, { facts, time, number, extension, move }: Values): string {
	switch (part.kind) {
		case 'literal':
			return part.text
		case 'date':
			return cased(formatDate(part.format, time, move.language), part.letterCase)
		case 'number':
			return part.digits === null ? number : number.slice(-part.digits).padStart(part.digits, '0')
		case 'seq':
			return String(move.sequence).padStart(part.digits ?? 0, '0')
		case 'name':
			return cased(tokenValue(facts.baseName), part.letterCase)
		case 'ext':
			return cased(tokenValue(extension), part.letterCase)
		case 'camera':
			return cased(tokenValue(facts.model), part.letterCase)
		case 'make':
			return cased(tokenValue(facts.make), part.letterCase)
		case 'job':
			return cased(tokenValue(move.jobCode), part.letterCase)
	}
}

/** The sanitised value, or `unknown` when nothing is left. */
function tokenValue(value: string | null): string {
	return sanitiseValue(value ?? '') || UNKNOWN
}

/** The value in the token's letter case. */
function cased(value: string, letterCase: LetterCase): string {
	switch (letterCase) {
		case 'lower':
			return value.toLowerCase()
		case 'upper':
			return value.toUpperCase()
		case 'as-is':
			return value
	}
}

const FALLBACK_LANGUAGE = 'en'
const monthFormats = new Map<string, Intl.DateTimeFormat>()

/** The full month name in the language, sanitised; English where that leaves no letter (ru, ja). */
function monthName(time: Date, language: string): string {
	const nameIn = (tag: string): string => {
		const format = monthFormats.get(tag) ?? new Intl.DateTimeFormat(tag, { month: 'long', timeZone: 'UTC' })
		monthFormats.set(tag, format)
		return sanitiseValue(format.format(time))
	}
	const name = nameIn(language)
	return /[A-Za-z]/.test(name) ? name : nameIn(FALLBACK_LANGUAGE)
}

/** The format with each code replaced by the time's field, read in UTC. */
function formatDate(format: string, time: Date, language: string): string {
	const year = time.getUTCFullYear()
	const codes: Readonly<Record<string, string | (() => string)>> = {
		Y: pad(year, 4),
		y: pad(year % 100, 2),
		m: pad(time.getUTCMonth() + 1, 2),
		d: pad(time.getUTCDate(), 2),
		j: pad((Date.UTC(year, time.getUTCMonth(), time.getUTCDate()) - Date.UTC(year, 0, 1)) / MS_PER_DAY + 1, 3),
		H: pad(time.getUTCHours(), 2),
		M: pad(time.getUTCMinutes(), 2),
		S: pad(time.getUTCSeconds(), 2),
		B: () => monthName(time, language),
	}
	return format.replace(/%(.)/g, (_match, code: string) => {
		const value = codes[code] ?? ''
		return typeof value === 'function' ? value() : value
	})
}

/** The number zero-padded to the digits. */
function pad(value: number, digits: number): string {
	return String(value).padStart(digits, '0')
}
