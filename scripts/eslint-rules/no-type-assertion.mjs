// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses chained type assertions and plain ones without a same-line `// cast: <reason>` (docs/dev/lint-rules.md#double-assertion).

const ASSERTIONS = new Set(['TSAsExpression', 'TSTypeAssertion'])
const CAST_REASON = /^\s*cast:\s*\S/
export const DOUBLE_MESSAGE = 'Do not chain type assertions (as unknown as, as any as). Use a type guard, a parser or a corrected type instead (docs/dev/lint-rules.md#double-assertion).'
export const PLAIN_MESSAGE = 'A type assertion hides a wrong type. Use a type guard or a corrected type instead, or add a same-line "// cast: <reason>" (docs/dev/lint-rules.md#plain-assertion).'

const isConst = (node) => node.typeAnnotation?.type === 'TSTypeReference' && node.typeAnnotation.typeName?.name === 'const'
const isOuter = (node) => !ASSERTIONS.has(node.parent?.type)
const isChained = (node) => ASSERTIONS.has(node.expression?.type) || !isOuter(node)

/**
 * A rule that reports chained assertions (`double`) or plain ones without a reason (`plain`).
 *
 * @param {'double' | 'plain'} mode which findings the rule reports
 */
function createRule(mode) {
	return {
		meta: { type: 'problem', schema: [], messages: { found: mode === 'double' ? DOUBLE_MESSAGE : PLAIN_MESSAGE } },
		create(context) {
			const { sourceCode } = context
			const reasoned = (node) => sourceCode.getAllComments().some((comment) => comment.type === 'Line' && comment.loc.start.line === node.loc.end.line && CAST_REASON.test(comment.value))
			const check = (node) => {
				if (isConst(node)) {
					return
				}
				// A chain is reported once, at its outermost assertion.
				const found = mode === 'double' ? isChained(node) && isOuter(node) : !isChained(node) && !reasoned(node)
				if (found) {
					context.report({ node, messageId: 'found' })
				}
			}
			return { TSAsExpression: check, TSTypeAssertion: check }
		},
	}
}

export default { rules: { 'no-double-assertion': createRule('double'), 'no-plain-assertion': createRule('plain') } }
