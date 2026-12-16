// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses a unit test that reads the text of a file under src/ or lib/ (docs/dev/lint-rules.md#source-text-reads).

export const MESSAGE = 'A unit test must not read production source text. Use assertions on classes, attributes and emitted events in Vitest instead, and prove visual behaviour in a real-render e2e (docs/dev/lint-rules.md#source-text-reads).'

const READERS = new Set(['readFileSync', 'readFile', 'createReadStream'])
const SOURCE_FRAGMENT = /^(\.{1,2}\/)*(src|lib)(\/|$)/
const MAX_DEPTH = 5

/**
 * The name of the called function, plain or as a member.
 *
 * @param {import('estree').Expression} callee the called expression
 */
function calleeName(callee) {
	if (callee.type === 'MemberExpression') {
		return callee.computed ? undefined : callee.property.name
	}
	return callee.name
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
	meta: {
		type: 'problem',
		docs: { description: 'Forbid a unit test reading the text of a file under src/ or lib/' },
		schema: [],
	},
	create(context) {
		const sourceCode = context.sourceCode

		/**
		 * Whether a string fragment of a path expression starts in src/ or lib/.
		 *
		 * @param {string} text the literal text
		 */
		const isSourceFragment = (text) => SOURCE_FRAGMENT.test(text)

		/**
		 * Whether the path expression names a file under src/ or lib/, following a constant to its value.
		 *
		 * @param {import('estree').Node | null | undefined} node the expression
		 * @param {number} depth how many constants were followed
		 */
		function pointsIntoSource(node, depth) {
			if (!node || depth > MAX_DEPTH) {
				return false
			}
			switch (node.type) {
				case 'Literal':
					return typeof node.value === 'string' && isSourceFragment(node.value)
				case 'TemplateLiteral':
					return node.quasis.some((quasi) => isSourceFragment(quasi.value.cooked ?? ''))
						|| node.expressions.some((expression) => pointsIntoSource(expression, depth))
				case 'Identifier': {
					const variable = sourceCode.getScope(node).references.find((reference) => reference.identifier === node)?.resolved
					const definition = variable?.defs.find((def) => def.node.type === 'VariableDeclarator' && def.node.id === def.name)
					return pointsIntoSource(definition?.node.init, depth + 1)
				}
				case 'CallExpression':
				case 'NewExpression':
					return node.arguments.some((argument) => pointsIntoSource(argument, depth))
				case 'BinaryExpression':
					return pointsIntoSource(node.left, depth) || pointsIntoSource(node.right, depth)
				case 'TSAsExpression':
				case 'TSNonNullExpression':
				case 'TSSatisfiesExpression':
					return pointsIntoSource(node.expression, depth)
				default:
					return false
			}
		}

		return {
			CallExpression(call) {
				if (READERS.has(calleeName(call.callee)) && pointsIntoSource(call.arguments[0], 0)) {
					context.report({ node: call, message: MESSAGE })
				}
			},
		}
	},
}
