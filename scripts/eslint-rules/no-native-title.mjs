// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses the browser's own tooltip on a control; the shared one shows on touch and focus too (APP-002.15).

/** The control tags; `component` counts, as its tag is known only at run time. */
const CONTROLS = new Set(['button', 'a', 'input', 'select', 'ncbutton', 'ncactionbutton', 'component'])
export const MESSAGE = 'A native title shows on mouse hover only. Use v-bind="tip(label, key)" instead (docs/dev/lint-rules.md#native-title).'

/**
 * The name of a static or bound attribute; undefined for another directive.
 *
 * @param {object} attribute an attribute node of the template
 */
function attributeName(attribute) {
	if (!attribute.directive) {
		return attribute.key.name
	}
	return attribute.key.name.name === 'bind' ? attribute.key.argument?.name : undefined
}

/** @type {import('eslint').Rule.RuleModule} */
const noNativeTitle = {
	meta: { type: 'problem', schema: [], messages: { title: MESSAGE } },
	create(context) {
		return context.sourceCode.parserServices.defineTemplateBodyVisitor({
			VElement(node) {
				const { attributes } = node.startTag
				const isControl = CONTROLS.has(node.name.replaceAll('-', '')) || attributes.some((attribute) => attributeName(attribute) === 'role')
				attributes
					.filter((attribute) => isControl && attributeName(attribute) === 'title')
					.forEach((attribute) => context.report({ node: attribute, messageId: 'title' }))
			},
		})
	},
}

export default { rules: { 'no-native-title': noNativeTitle } }
