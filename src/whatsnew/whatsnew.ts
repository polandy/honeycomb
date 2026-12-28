// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The one reader of whatsnew.md (spec APP-007), shared with scripts/whatsnew-check.sh: no imports, so plain node runs it.

const TITLE_LINE = '# What\'s new'
const MAX_POINTS = 5
const MAX_LENGTH = 160
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const LANGUAGE = /^[a-z]{2}$/
const POINT = /^- \*\*([^*]+)\*\* ([^`]+) `([^`]+)`$/
// Comment lines carry markdownlint settings.
const COMMENT = /^<!--.*-->$/
const NOTHING = /^nothing visible: (\S.*)$/
// Links, addresses, issue numbers and Markdown; the place keeps ">" for its " > " separator.
const NOT_PLAIN = /[`*_<[\]]|:\/\/|www\.|#\d/

/** One thing a person can do or see since a release. */
export interface WhatsNewPoint {
	title: string
	text: string
	place: string
}

/** One release: points per language, or why there is nothing to see. */
export interface WhatsNewSection {
	version: string
	nothingVisible: string | null
	points: Record<string, WhatsNewPoint[]>
}

/** The whole file, sections in file order. */
export interface WhatsNew {
	languages: string[]
	since: string
	sections: WhatsNewSection[]
}

/** The file breaks the format; the message names the place. */
export class WhatsNewError extends Error {
	override name = 'WhatsNewError'
}

/** Whether the text is a released version number such as 1.2.3. */
export function isVersion(text: string): boolean {
	return VERSION.test(text)
}

/** Orders two versions by their numbers; negative when the first is older. */
export function compareVersions(first: string, second: string): number {
	const other = second.split('.').map(Number)
	const differences = first.split('.').map((part, i) => Number(part) - (other[i] ?? 0))
	return differences.find((difference) => difference !== 0) ?? 0
}

/** The value of one "key: value" header line. */
function headerValue(line: string | undefined, key: string): string {
	const prefix = `${key}: `
	if (!line?.startsWith(prefix)) {
		throw new WhatsNewError(`the header needs "${prefix}…", found "${line ?? ''}"`)
	}
	return line.slice(prefix.length).trim()
}

/** The app's languages, default first. */
function readLanguages(line: string | undefined): string[] {
	const languages = headerValue(line, 'languages').split(',').map((part) => part.trim())
	if (!languages.every((language) => LANGUAGE.test(language)) || new Set(languages).size !== languages.length) {
		throw new WhatsNewError(`languages: two-letter codes, each once, found "${languages.join(', ')}"`)
	}
	return languages
}

/** One point line, checked for plain words and length. */
function readPoint(line: string, version: string): WhatsNewPoint {
	const [, title = '', text = '', place = ''] = POINT.exec(line) ?? []
	if (title === '' || [title, text, place].some((part) => NOT_PLAIN.test(part)) || `${title}${text}`.includes('>')) {
		throw new WhatsNewError(`${version}: not a point "- **…** … \`place\`" in plain words: "${line}"`)
	}
	const length = [...`${title} ${text}`].length
	if (length > MAX_LENGTH) {
		throw new WhatsNewError(`${version}: a point has ${length} characters before the place, ${MAX_LENGTH} at most`)
	}
	return { title, text, place }
}

/** The "### <language>" blocks of a section. */
function readBlocks(version: string, lines: string[], languages: string[]): Record<string, WhatsNewPoint[]> {
	const points: Record<string, WhatsNewPoint[]> = {}
	let block: WhatsNewPoint[] | undefined
	for (const line of lines) {
		if (line.startsWith('### ')) {
			const language = line.slice('### '.length).trim()
			if (!languages.includes(language) || points[language]) {
				throw new WhatsNewError(`${version}: the block "${line}" is unknown or there twice`)
			}
			block = points[language] = []
		} else if (block) {
			block.push(readPoint(line, version))
		} else {
			throw new WhatsNewError(`${version}: expected "### <language>" or "nothing visible: <reason>", found "${line}"`)
		}
	}
	const counts = languages.map((language) => {
		const count = points[language]?.length ?? 0
		if (count === 0) {
			throw new WhatsNewError(`${version}: the block "### ${language}" is missing or has no point`)
		}
		if (count > MAX_POINTS) {
			throw new WhatsNewError(`${version}: more than ${MAX_POINTS} points; fold them together`)
		}
		return count
	})
	if (new Set(counts).size > 1) {
		throw new WhatsNewError(`${version}: the languages have different numbers of points`)
	}
	return points
}

/** A section: its blocks, or why there is nothing to see. */
function readSection(version: string, lines: string[], languages: string[]): WhatsNewSection {
	const reason = lines.length === 1 ? NOTHING.exec(lines[0] ?? '')?.[1] : undefined
	if (reason !== undefined && !NOT_PLAIN.test(reason)) {
		return { version, nothingVisible: reason, points: {} }
	}
	return { version, nothingVisible: null, points: readBlocks(version, lines, languages) }
}

/** Reads the file; throws WhatsNewError where it breaks the format. */
export function parseWhatsNew(source: string): WhatsNew {
	const [title, ...rest] = source.split('\n').map((line) => line.trimEnd()).filter((line) => line !== '' && !COMMENT.test(line))
	if (title !== TITLE_LINE) {
		throw new WhatsNewError(`line 1 must be "${TITLE_LINE}"`)
	}
	const languages = readLanguages(rest[0])
	const since = headerValue(rest[1], 'since')
	if (!isVersion(since)) {
		throw new WhatsNewError(`since: not a version "${since}"`)
	}
	const blocks: { version: string, lines: string[] }[] = []
	for (const line of rest.slice(2)) {
		if (line.startsWith('## ')) {
			const version = line.slice('## '.length).trim()
			if (!isVersion(version)) {
				throw new WhatsNewError(`a section heading is "## <version>", found "${line}"`)
			}
			blocks.push({ version, lines: [] })
		} else {
			const block = blocks.at(-1)
			if (!block) {
				throw new WhatsNewError(`text before the first section: "${line}"`)
			}
			block.lines.push(line)
		}
	}
	return { languages, since, sections: blocks.map(({ version, lines }) => readSection(version, lines, languages)) }
}
