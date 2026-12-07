// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Fails for each spec marker under a directory that sits in no test that runs and asserts, less the allow-list (docs/dev/specs/README.md).
// Usage: node scripts/spec-markers.mjs <tests dir> <allow-list> [allow-list on the base branch]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { argv, exit, stdout } from 'node:process'

const MARKER = /^[ \t]*(?:\/\/|#|\*) spec: (.*)$/
const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.vue'])
const SKIPPED = new Set(['skip', 'todo', 'fixme'])
const NOT_A_TEST = new Set(['beforeEach', 'afterEach', 'beforeAll', 'afterAll', 'step', 'use', 'extend', 'info', 'configure', 'setTimeout', 'slow', 'fail'])
const CALL_ARGUMENTS = new Set(['each', 'for', 'skipIf', 'runIf'])
const REGEX_BEFORE = new Set([...'(,=:[!&|?{};+-*%<>~^'])
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void', 'await', 'yield'])

/**
 * Every file below `dir`, sorted.
 *
 * @param {string} dir the directory to walk
 */
function files(dir) {
	return readdirSync(dir, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name))
		.flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]))
}

/**
 * Index just past the bracket that closes the one at `open`, in masked code.
 *
 * @param {string} code masked source
 * @param {number} open offset of the opening bracket
 */
function closing(code, open) {
	let depth = 0
	for (let i = open; i < code.length; i++) {
		if ('([{'.includes(code[i])) {
			depth++
		} else if (')]}'.includes(code[i]) && --depth === 0) {
			return i + 1
		}
	}
	return code.length
}

/**
 * TypeScript with the insides of comments, strings, templates and regular expressions blanked; offsets and lines kept.
 *
 * @param {string} src the source file
 */
function maskTs(src) {
	const out = [...src]
	const blank = (from, to) => {
		for (let i = from; i < to; i++) {
			if (out[i] !== '\n') {
				out[i] = ' '
			}
		}
	}
	const braces = [] // per open `${`, the brace depth inside it
	let i = 0
	let last = ''
	let word = ''
	const template = () => {
		const start = i++
		while (i < src.length && src[i] !== '`') {
			if (src[i] === '\\') {
				i += 2
			} else if (src[i] === '$' && src[i + 1] === '{') {
				blank(start + 1, i)
				braces.push(0)
				i += 2
				return
			} else { i++ }
		}
		blank(start + 1, i)
		i++
	}
	while (i < src.length) {
		const c = src[i]
		if (c === '/' && src[i + 1] === '/') {
			const end = src.indexOf('\n', i)
			blank(i, end < 0 ? src.length : end)
			i = end < 0 ? src.length : end
		} else if (c === '/' && src[i + 1] === '*') {
			const end = src.indexOf('*/', i + 2)
			blank(i, end < 0 ? src.length : end + 2)
			i = end < 0 ? src.length : end + 2
		} else if (c === '\'' || c === '"') {
			const start = i++
			while (i < src.length && src[i] !== c && src[i] !== '\n') {
				i += src[i] === '\\' ? 2 : 1
			}
			blank(start + 1, i)
			i++
			last = c
		} else if (c === '`') {
			template()
			last = '`'
		} else if (c === '}' && braces.length > 0 && braces.at(-1) === 0) {
			braces.pop()
			template()
			last = '`'
		} else if (c === '/' && (last === '' || REGEX_BEFORE.has(last) || REGEX_AFTER_WORD.has(word))) {
			const start = i++
			let inClass = false
			while (i < src.length && src[i] !== '\n' && (inClass || src[i] !== '/')) {
				if (src[i] === '\\') {
					i++
				} else if (src[i] === '[') {
					inClass = true
				} else if (src[i] === ']') {
					inClass = false
				}
				i++
			}
			blank(start + 1, i)
			i++
			last = '/'
		} else {
			if (c === '{' && braces.length > 0) {
				braces[braces.length - 1]++
			}
			if (c === '}' && braces.length > 0) {
				braces[braces.length - 1]--
			}
			if (/\w/.test(c)) {
				word = /\w/.test(last) ? word + c : c
			}
			if (!/\s/.test(c)) {
				last = c
			}
			i++
		}
	}
	return out.join('')
}

/**
 * PHP with the insides of comments, strings and heredocs blanked; `#[` stays an attribute.
 *
 * @param {string} src the source file
 */
function maskPhp(src) {
	const out = [...src]
	const blank = (from, to) => {
		for (let i = from; i < to; i++) {
			if (out[i] !== '\n') {
				out[i] = ' '
			}
		}
	}
	let i = 0
	while (i < src.length) {
		const c = src[i]
		const heredoc = c === '<' ? /^<<<[ \t]*(['"]?)(\w+)\1\r?\n/.exec(src.slice(i, i + 80)) : null
		if (heredoc) {
			const end = new RegExp(`^[ \\t]*${heredoc[2]}\\b`, 'm')
			const body = i + heredoc[0].length
			const found = end.exec(src.slice(body))
			const stop = found ? body + found.index : src.length
			blank(body, stop)
			i = stop
		} else if ((c === '/' && src[i + 1] === '/') || (c === '#' && src[i + 1] !== '[')) {
			const end = src.indexOf('\n', i)
			blank(i, end < 0 ? src.length : end)
			i = end < 0 ? src.length : end
		} else if (c === '/' && src[i + 1] === '*') {
			const end = src.indexOf('*/', i + 2)
			blank(i, end < 0 ? src.length : end + 2)
			i = end < 0 ? src.length : end + 2
		} else if (c === '\'' || c === '"') {
			const start = i++
			while (i < src.length && src[i] !== c) {
				i += src[i] === '\\' ? 2 : 1
			}
			blank(start + 1, i)
			i++
		} else { i++ }
	}
	return out.join('')
}

/**
 * The it/test blocks of masked TypeScript: start and end offset, whether they run and assert.
 *
 * @param {string} code masked source
 */
function tsTests(code) {
	const blocks = []
	const skippedRanges = []
	for (const match of code.matchAll(/(?<![\w.$])(x?it|x?test|x?describe)\b/g)) {
		const name = match[1]
		const modifiers = []
		let i = match.index + name.length
		for (;;) {
			while (/\s/.test(code[i])) {
				i++
			}
			if (code[i] !== '.') {
				break
			}
			i++
			while (/\s/.test(code[i])) {
				i++
			}
			const modifier = /^\w+/.exec(code.slice(i))?.[0] ?? ''
			modifiers.push(modifier)
			i += modifier.length
			while (/\s/.test(code[i])) {
				i++
			}
			if (CALL_ARGUMENTS.has(modifier) && code[i] === '(') {
				i = closing(code, i)
			} else if (CALL_ARGUMENTS.has(modifier) && code[i] === '`') {
				i = code.indexOf('`', i + 1) + 1
			}
		}
		if (code[i] !== '(' || modifiers.some((modifier) => NOT_A_TEST.has(modifier))) {
			continue
		}
		let first = i + 1
		while (/\s/.test(code[first])) {
			first++
		}
		// A call without a title, such as test.skip(condition) inside a test, declares nothing.
		if (!'\'"`'.includes(code[first])) {
			continue
		}
		const end = closing(code, i)
		const skipped = name.startsWith('x') || modifiers.some((modifier) => SKIPPED.has(modifier))
		if (name.endsWith('describe') || modifiers.includes('describe')) {
			if (skipped) {
				skippedRanges.push([match.index, end])
			}
			continue
		}
		const asserts = /\bexpect\s*(?:\.\s*\w+\s*)*\(/.test(code.slice(i, end))
		blocks.push({ start: match.index, end, skipped, asserts })
	}
	for (const block of blocks) {
		if (skippedRanges.some(([from, to]) => block.start >= from && block.start < to)) {
			block.skipped = true
		}
	}
	return blocks
}

/**
 * The test methods of masked PHP, from their first attribute or modifier to their closing brace.
 *
 * @param {string} code masked source
 */
function phpTests(code) {
	const blocks = []
	for (const match of code.matchAll(/\bfunction\s+(\w+)\s*\(/g)) {
		const headFrom = Math.max(code.lastIndexOf(';', match.index), code.lastIndexOf('{', match.index), code.lastIndexOf('}', match.index)) + 1
		const head = code.slice(headFrom, match.index)
		const isTest = (match[1].startsWith('test') && /\bpublic\b/.test(head)) || /#\[\s*(?:\\?\w+\\)*Test\s*[\](,]/.test(head)
		const open = code.indexOf('{', closing(code, match.index + match[0].length - 1))
		if (open < 0) {
			continue
		}
		const end = closing(code, open)
		const body = code.slice(open, end)
		const start = headFrom + head.search(/\S/)
		if (!isTest) {
			blocks.push({ start, end, skipped: false, asserts: false })
			continue
		}
		const skipped = /\bmarkTest(?:Skipped|Incomplete)\s*\(/.test(body)
		const asserts = /\b(?:assert|expect)\w*\s*\(/.test(body)
		blocks.push({ start, end, skipped, asserts })
	}
	return blocks
}

/**
 * The markers of one file that sit in no test that runs and asserts; `key` is their allow-list entry.
 *
 * @param {string} file path of a test file
 */
function violations(file) {
	const src = readFileSync(file, 'utf8')
	const lines = src.split('\n')
	const markers = lines.flatMap((line, index) => {
		const match = MARKER.exec(line)
		return match ? [{ line: index + 1, criteria: match[1].trim() }] : []
	})
	if (markers.length === 0) {
		return []
	}
	const extension = extname(file)
	const php = extension === '.php'
	const report = (marker) => ({ file, ...marker, key: `${file}: ${marker.criteria}` })
	if (!php && !TS_EXTENSIONS.has(extension)) {
		return markers.map(report)
	}
	const code = php ? maskPhp(src) : maskTs(src)
	const lineStarts = [0]
	for (let i = 0; i < code.length; i++) {
		if (code[i] === '\n') {
			lineStarts.push(i + 1)
		}
	}
	const lineOf = (offset) => {
		let line = 0
		while (line + 1 < lineStarts.length && lineStarts[line + 1] <= offset) {
			line++
		}
		return line + 1
	}
	const codeLines = code.split('\n')
	const blocks = (php ? phpTests(code) : tsTests(code)).map((block) => ({ ...block, first: lineOf(block.start), last: lineOf(block.end - 1) }))
	return markers.filter((marker) => {
		let next = marker.line + 1
		while (next <= codeLines.length && (codeLines[next - 1].trim() === '' || MARKER.test(lines[next - 1]))) {
			next++
		}
		const inside = blocks.filter((block) => block.first <= marker.line && marker.line <= block.last).at(-1)
		const block = inside ?? blocks.find((block) => block.first === next)
		return !block || block.skipped || !block.asserts
	}).map(report)
}

/**
 * The entries of an allow-list file, `<file>: <criteria>` per line, blank and `#` lines left out.
 *
 * @param {string|undefined} path the allow-list file, if any
 */
function entries(path) {
	if (!path || !existsSync(path)) {
		return []
	}
	return readFileSync(path, 'utf8').split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#'))
}

/**
 * Removes one occurrence of each of `taken` from `list` and returns what is left.
 *
 * @param {string[]} list the entries to take from
 * @param {string[]} taken the entries to remove
 */
function without(list, taken) {
	const left = [...list]
	for (const item of taken) {
		const index = left.indexOf(item)
		if (index >= 0) {
			left.splice(index, 1)
		}
	}
	return left
}

const [testsDir, allowList, baseList] = argv.slice(2)
const found = files(testsDir).flatMap(violations)
const allowed = entries(allowList)
let failed = false
const unlisted = without(found.map((violation) => violation.key), allowed)
for (const violation of found) {
	const index = unlisted.indexOf(violation.key)
	if (index < 0) {
		continue
	}
	unlisted.splice(index, 1)
	stdout.write(`${violation.file}:${violation.line}: spec: ${violation.criteria} sits in no test that runs and asserts; move it onto one\n`)
	failed = true
}
for (const entry of without(allowed, found.map((violation) => violation.key))) {
	stdout.write(`${allowList}: '${entry}' is no violation any more; delete the line\n`)
	failed = true
}
if (baseList) {
	for (const entry of without(allowed, entries(baseList))) {
		stdout.write(`${allowList}: '${entry}' is new; the allow-list may only shrink, fix the marker instead\n`)
		failed = true
	}
}
exit(failed ? 1 : 0)
