// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Warns on a string literal that is compared, switched on or repeated across files (docs/dev/lint-rules.md#magic-string).
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import process from 'node:process'
import tseslint from 'typescript-eslint'

const FIX = 'Use a named exported UPPER_SNAKE_CASE constant in the module that owns the concept instead (docs/dev/lint-rules.md#magic-string).'
export const COMPARED_MESSAGE = `A compared or switched string is a magic string. ${FIX}`
export const REPEATED_MESSAGE = `"{{value}}" also appears in {{file}}. ${FIX}`

const REPO_ROOT = resolve(import.meta.dirname, '../..')
const SOURCE_FOLDER = 'src'
const SOURCE_FILE = /\.(ts|vue)$/
const TEST_FILE = /(\.(test|spec)\.ts$)|(^|\/)tests\//
const VUE_SCRIPT = /<script\b[^>]*>([\s\S]*?)<\/script>/g
const MIN_REPEATED_LENGTH = 3
const COMPARISONS = new Set(['===', '!==', '==', '!='])
const I18N_CALLS = new Set(['t', 'n', 'translate', 'translatePlural'])
const CONSTANT_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/
const IMPORT_SOURCES = new Set(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'])
const MODULE_NAMES = new Set(['TSExternalModuleReference', 'TSModuleDeclaration'])
const DATA_NODES = new Set(['ArrayExpression', 'ObjectExpression', 'Property', 'TSAsExpression', 'TSSatisfiesExpression'])
const KEYED = new Set(['Property', 'PropertyDefinition', 'MethodDefinition', 'TSPropertySignature', 'TSAbstractPropertyDefinition', 'TSAbstractMethodDefinition', 'TSMethodSignature'])

const isString = (node) => node.type === 'Literal' && typeof node.value === 'string'
const isI18nCall = (node) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && I18N_CALLS.has(node.callee.name)
const isAsConst = (node) => node?.type === 'TSAsExpression' && node.typeAnnotation.type === 'TSTypeReference' && node.typeAnnotation.typeName.name === 'const'
const isExported = (declarator) => declarator.parent.parent?.type === 'ExportNamedDeclaration'
const isComparison = (node) => node.type === 'BinaryExpression' && COMPARISONS.has(node.operator)
const isTypeofCheck = (node) => isComparison(node.parent) && [node.parent.left, node.parent.right].some((side) => side.type === 'UnaryExpression' && side.operator === 'typeof')

/**
 * Whether the literal names a key: of an object, class, interface or enum, in obj['key'] or 'key' in obj.
 *
 * @param {object} node a string Literal with parent links
 */
function isKey(node) {
	const { parent } = node
	return (KEYED.has(parent.type) && parent.key === node)
		|| (parent.type === 'TSEnumMember' && parent.id === node)
		|| (parent.type === 'MemberExpression' && parent.computed && parent.property === node)
		|| (parent.type === 'BinaryExpression' && parent.operator === 'in' && parent.left === node)
}

/**
 * Whether the literal is the module path of an import, an export or a module declaration.
 *
 * @param {object} node a string Literal with parent links
 */
function isModulePath(node) {
	return (IMPORT_SOURCES.has(node.parent.type) && node.parent.source === node) || MODULE_NAMES.has(node.parent.type)
}

/**
 * Whether the declarator defines a constant: a const that is exported, named UPPER_SNAKE_CASE or ends in as const.
 *
 * @param {object} node a node with parent links
 */
function isConstantDeclarator(node) {
	return node.type === 'VariableDeclarator' && node.parent.kind === 'const'
		&& (isAsConst(node.init) || isExported(node) || (node.id.type === 'Identifier' && CONSTANT_NAME.test(node.id.name)))
}

/**
 * Why a string literal is out of scope: 'ignored' (never counted), 'definition' (counted, never reported) or null.
 *
 * @param {object} node a string Literal with parent links
 */
function exemption(node) {
	const directive = node.parent.type === 'ExpressionStatement' && node.parent.directive !== undefined
	if (directive || isKey(node) || isModulePath(node) || isTypeofCheck(node)) {
		return 'ignored'
	}
	for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
		if (ancestor.type === 'TSLiteralType' || isI18nCall(ancestor)) {
			return 'ignored'
		}
	}
	let container = node.parent
	while (DATA_NODES.has(container.type)) {
		container = container.parent
	}
	return isConstantDeclarator(container) ? 'definition' : null
}

const isCompared = (node) => node.value !== '' && ((node.parent.type === 'SwitchCase' && node.parent.test === node) || isComparison(node.parent))

/**
 * Calls visit for every node below root after linking it to its parent.
 *
 * @param {object} root an ESTree node
 * @param {(node: object) => void} visit the callback
 */
function walk(root, visit) {
	for (const [key, value] of Object.entries(root)) {
		if (key === 'parent') {
			continue
		}
		for (const child of Array.isArray(value) ? value : [value]) {
			if (child !== null && typeof child === 'object' && typeof child.type === 'string') {
				child.parent = root
				visit(child)
				walk(child, visit)
			}
		}
	}
}

/**
 * The counted string values of one source: the TypeScript file or the script blocks of a component.
 *
 * @param {{ path: string, text: string }} source the file
 * @return {Set<string>}
 */
function countedValues(source) {
	const scripts = source.path.endsWith('.vue') ? [...source.text.matchAll(VUE_SCRIPT)].map((match) => match[1]) : [source.text]
	const values = new Set()
	for (const script of scripts) {
		const { ast } = tseslint.parser.parseForESLint(script, { sourceType: 'module', range: true, filePath: 'script.ts' })
		walk(ast, (node) => {
			if (isString(node) && node.value.length >= MIN_REPEATED_LENGTH && exemption(node) !== 'ignored') {
				values.add(node.value)
			}
		})
	}
	return values
}

/**
 * The TypeScript and Vue files under src/, with paths relative to the repository root.
 *
 * @return {{ path: string, text: string }[]}
 */
export function projectSources() {
	return readdirSync(join(REPO_ROOT, SOURCE_FOLDER), { recursive: true })
		.map((file) => join(SOURCE_FOLDER, file))
		.filter((path) => SOURCE_FILE.test(path) && !TEST_FILE.test(path))
		.map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), 'utf8') }))
}

/**
 * The no-magic-string rule over the given sources; the index of values per file is built once, on first use.
 *
 * @param {() => { path: string, text: string }[]} readSources the files a repeated literal is looked up in
 * @param {string} root the folder the source paths are relative to
 */
export function createNoMagicString(readSources, root = process.cwd()) {
	let index
	const filesOf = () => {
		index ??= readSources().map((source) => ({ path: source.path, values: countedValues(source) }))
		return index
	}
	return {
		meta: { type: 'suggestion', schema: [], messages: { compared: COMPARED_MESSAGE, repeated: REPEATED_MESSAGE } },
		create(context) {
			const filename = resolve(root, context.filename)
			if (TEST_FILE.test(relative(root, filename))) {
				return {}
			}
			return {
				Literal(node) {
					if (!isString(node) || exemption(node) !== null) {
						return
					}
					if (isCompared(node)) {
						context.report({ node, messageId: 'compared' })
						return
					}
					const other = node.value.length >= MIN_REPEATED_LENGTH
						&& filesOf().find((file) => resolve(root, file.path) !== filename && file.values.has(node.value))
					if (other) {
						context.report({ node, messageId: 'repeated', data: { value: node.value, file: other.path } })
					}
				},
			}
		},
	}
}

export default { rules: { 'no-magic-string': createNoMagicString(projectSources, REPO_ROOT) } }
