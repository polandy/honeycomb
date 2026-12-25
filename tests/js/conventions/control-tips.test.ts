// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SFCTemplateBlock } from 'vue/compiler-sfc'

import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

type TemplateChildNode = NonNullable<SFCTemplateBlock['ast']>['children'][number]
type ElementNode = Extract<TemplateChildNode, { tag: string }>

/** The node types of Vue's template parser that the test reads. */
const NodeTypes = { ELEMENT: 1, ATTRIBUTE: 6, DIRECTIVE: 7 } as const

const ROOT = resolve(import.meta.dirname, '../../..')
const CONTROL_TAGS = /^(?:button|a|input|select|summary|BusyButton|DownloadButton|Nc(?:Button|Action(?:Button|Checkbox|Radio|Link)|Actions|CheckboxRadioSwitch|Select|AppNavigationItem))$/
const CONTROL_ROLES = /^(?:button|tab|slider|option|menuitem(?:radio|checkbox)?|switch|checkbox|radio)$/
/** The input types that are controls; a text field keeps its visible label and gets no bubble (APP-002.15). */
const INPUT_CONTROLS = new Set(['checkbox', 'radio', 'range'])
const TIP_BINDING = /tip\b/i

/** The value of a static attribute. */
const attribute = (node: ElementNode, name: string) => node.props.flatMap((prop) => prop.type === NodeTypes.ATTRIBUTE && prop.name === name ? [prop.value?.content ?? ''] : [])[0]

/** Whether the element is a control that needs a tooltip. */
function isControl(node: ElementNode): boolean {
	return node.tag === 'input'
		? INPUT_CONTROLS.has(attribute(node, 'type') ?? 'text')
		: CONTROL_TAGS.test(node.tag) || CONTROL_ROLES.test(attribute(node, 'role') ?? '')
}

/** Whether the element binds a tooltip: `v-bind` or `v-entry` with a tip, or `data-tip`. */
function hasTip(node: ElementNode) {
	return node.props.some((prop) => prop.type === NodeTypes.DIRECTIVE
		? (prop.name === 'entry' || (prop.name === 'bind' && prop.arg === undefined)) && TIP_BINDING.test(prop.exp?.loc.source ?? '')
		: prop.name === 'data-tip')
}

/** The controls below the nodes that have no tooltip, as `line tag`. */
function controlsWithoutTip(nodes: readonly TemplateChildNode[]): string[] {
	return nodes.flatMap((node) => node.type !== NodeTypes.ELEMENT
		? []
		: [...(isControl(node) && !hasTip(node) ? [`${node.loc.start.line} ${node.tag}`] : []), ...controlsWithoutTip(node.children)])
}

/** The top nodes of a component's template. */
const templateOf = (source: string) => parse(source).descriptor.template?.ast?.children ?? []

describe('the controls of the templates', () => {
	// spec: APP-002.15
	it('all have the shared tooltip', () => {
		const files = globSync('src/**/*.vue', { cwd: ROOT })

		const missing = files.flatMap((file) => controlsWithoutTip(templateOf(readFileSync(resolve(ROOT, file), 'utf8'))).map((control) => `${file}:${control}`))

		expect(files.length).toBeGreaterThan(100)
		expect(missing).toEqual([])
	})

	// spec: APP-002.15
	it('are found without a tooltip, with one and as a text field', () => {
		const template = '<button /><NcButton v-bind="tip(name)" /><li role="option" /><input type="text"><input type="range"><NcActionButton v-entry="{ tip: entry.tip }" />'

		expect(controlsWithoutTip(templateOf(`<template>${template}</template>`))).toEqual(['1 button', '1 li', '1 input'])
	})
})
