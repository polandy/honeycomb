// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses a config whose custom lint message lacks the fix or the doc anchor (docs/dev/lint-rules.md).
import { readFileSync } from 'node:fs'

const RESTRICTING_RULES = /^(vue\/)?no-restricted-(syntax|properties|globals|imports)$/
const FIX = /\buse\b.+\binstead\b/i
const ANCHOR = /docs\/dev\/lint-rules\.md#([a-z0-9-]+)/

/**
 * The custom messages of every restricting rule in a flat config.
 *
 * @param {import('eslint').Linter.Config[]} config the flat config
 * @return {string[]}
 */
function configMessages(config) {
	const messages = []
	for (const entry of config) {
		for (const [rule, setting] of Object.entries(entry.rules ?? {})) {
			if (!RESTRICTING_RULES.test(rule) || !Array.isArray(setting)) {
				continue
			}
			for (const option of setting.slice(1)) {
				for (const item of [option, ...(option.patterns ?? [])]) {
					if (typeof item === 'object' && item.message !== undefined) {
						messages.push(item.message)
					}
				}
			}
		}
	}
	return messages
}

/**
 * Returns the config, or throws naming each message that lacks "use ... instead" or a lint-rules.md anchor.
 *
 * @param {import('eslint').Linter.Config[]} config the flat config
 * @param {string[]} customRuleMessages the messages of the in-repo rules
 * @param {string} docPath the lint rules document
 */
export function checkMessageForm(config, customRuleMessages, docPath) {
	const doc = readFileSync(docPath, 'utf8')
	const anchors = new Set([...doc.matchAll(/^## (.+)$/gm)].map((match) => match[1]))
	const problems = [...new Set([...configMessages(config), ...customRuleMessages])].flatMap((message) => {
		const anchor = ANCHOR.exec(message)?.[1]
		return [
			...FIX.test(message) ? [] : [`no use-instead part: ${message}`],
			...anchor !== undefined && anchors.has(anchor) ? [] : [`no docs/dev/lint-rules.md#anchor of a section: ${message}`],
		]
	})
	if (problems.length > 0) {
		throw new Error(`Custom lint messages state the problem and the fix (docs/dev/lint-rules.md):\n${problems.join('\n')}`)
	}
	return config
}
