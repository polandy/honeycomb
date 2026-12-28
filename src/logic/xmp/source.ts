// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How the attribute that declares a prefix starts. */
export const DECLARATION = 'xmlns:'

/** An attribute where it stands in the text: its qualified name, raw value and offsets. */
export interface SourceAttribute {
	readonly name: string
	readonly value: string
	readonly quote: string
	/** Where the white space before the name starts. */
	readonly start: number
	readonly valueStart: number
	readonly valueEnd: number
	/** Just after the closing quote. */
	readonly end: number
}

/** An element where it stands in the text, its children in order. */
export interface SourceElement {
	readonly name: string
	readonly start: number
	readonly nameEnd: number
	/** Where `/>` or `>` of the start tag begins, white space before it excluded. */
	readonly tagClose: number
	readonly selfClosing: boolean
	readonly contentStart: number
	readonly contentEnd: number
	readonly end: number
	readonly attributes: readonly SourceAttribute[]
	readonly children: readonly SourceElement[]
}

type Building = { -readonly [Field in keyof SourceElement]: SourceElement[Field] } & { children: SourceElement[] }

/** The attribute that binds the default namespace. */
const DEFAULT_DECLARATION = 'xmlns'
const NAME = /[^\s/>]+/y
const ATTRIBUTE = /(\s*)([^\s=/>]+)\s*=\s*(["'])/y
const TAG_END = /\s*(\/?)>/y
const SKIPPED = [['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>'], ['<!', '>']] as const
const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }

/** The root element of well-formed XML with the offsets of every element and attribute; `readXmp` has checked the text. */
export function scanXml(source: string): SourceElement {
	const stack: Building[] = []
	let root: SourceElement | undefined
	let at = source.indexOf('<')
	while (at >= 0) {
		const skipped = SKIPPED.find(([open]) => source.startsWith(open, at))
		if (skipped !== undefined) {
			at = source.indexOf('<', source.indexOf(skipped[1], at) + skipped[1].length)
			continue
		}
		if (source.startsWith('</', at)) {
			const element = stack.pop() as Building // cast: readXmp has checked every end tag has its start tag
			element.contentEnd = at
			element.end = source.indexOf('>', at) + 1
			at = source.indexOf('<', element.end)
			continue
		}
		const element = startTag(source, at)
		stack.at(-1)?.children.push(element)
		root ??= element
		if (!element.selfClosing) {
			stack.push(element)
		}
		at = source.indexOf('<', element.contentStart)
	}
	return root as SourceElement // cast: readXmp has checked the text holds a root element
}

/** The namespace URIs the element and its ancestors bind, by prefix, the default one under '', the innermost winning. */
export function scopeOf(path: readonly SourceElement[]): Map<string, string> {
	const scope = new Map<string, string>()
	for (const element of path) {
		for (const attribute of element.attributes) {
			if (attribute.name === DEFAULT_DECLARATION || attribute.name.startsWith(DECLARATION)) {
				scope.set(attribute.name.slice(DECLARATION.length), decodeValue(attribute.value))
			}
		}
	}
	return scope
}

/** The prefix of a qualified name, '' without one. */
export function prefixOf(name: string): string {
	return name.slice(0, Math.max(name.indexOf(':'), 0))
}

/** The local part of a qualified name. */
export function localOf(name: string): string {
	return name.slice(name.indexOf(':') + 1)
}

/** The white space between the last line break before the offset and the offset, '' when other text stands there. */
export function marginAt(source: string, offset: number): string {
	const line = source.slice(source.lastIndexOf('\n', offset - 1) + 1, offset)
	return /^[ \t]*$/.test(line) ? line : ''
}

/** A start tag and its attributes; the element's content offsets wait for its end tag. */
function startTag(source: string, start: number): Building {
	NAME.lastIndex = start + 1
	const name = (NAME.exec(source) as RegExpExecArray)[0] // cast: a start tag always has a name
	const attributes: SourceAttribute[] = []
	let at = NAME.lastIndex
	for (let match = matchAt(ATTRIBUTE, source, at); match !== null; match = matchAt(ATTRIBUTE, source, at)) {
		const [whole, , attributeName, quote] = match as [string, string, string, string] & RegExpExecArray // cast: the pattern has three groups, all required
		const valueStart = at + whole.length
		const valueEnd = source.indexOf(quote, valueStart)
		attributes.push({ name: attributeName, value: source.slice(valueStart, valueEnd), quote, start: at, valueStart, valueEnd, end: valueEnd + 1 })
		at = valueEnd + 1
	}
	const close = matchAt(TAG_END, source, at) as RegExpExecArray // cast: readXmp has checked every start tag is closed
	const selfClosing = close[1] === '/'
	const contentStart = at + close[0].length
	const tagClose = contentStart - (selfClosing ? 2 : 1)
	return { name, start, nameEnd: start + 1 + name.length, tagClose, selfClosing, contentStart, contentEnd: contentStart, end: contentStart, attributes, children: [] }
}

/** The match of a sticky pattern at the offset, or null. */
function matchAt(pattern: RegExp, source: string, at: number): RegExpExecArray | null {
	pattern.lastIndex = at
	return pattern.exec(source)
}

/** An attribute value with its character and entity references resolved. */
function decodeValue(raw: string): string {
	return raw.replace(/&(#x[\da-f]+|#\d+|\w+);/giu, (whole, reference: string) => {
		if (reference.startsWith('#')) {
			const hex = reference[1] === 'x' || reference[1] === 'X'
			return String.fromCodePoint(Number.parseInt(reference.slice(hex ? 2 : 1), hex ? 16 : 10))
		}
		return ENTITIES[reference] ?? whole
	})
}
