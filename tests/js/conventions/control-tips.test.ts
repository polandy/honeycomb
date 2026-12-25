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
const CONTROL_TAGS = /^(?:button|a|input|select|summary|BusyButton|Nc(?:Button|Action(?:Button|Checkbox|Radio|Link)|Actions|CheckboxRadioSwitch|RadioGroupButton|Select|AppNavigationItem))$/
const CONTROL_ROLES = /^(?:button|tab|slider|option|menuitem(?:radio|checkbox)?|switch|checkbox|radio)$/
/** The input types that are controls; a text field keeps its visible label and gets no bubble (APP-002.15). */
const INPUT_CONTROLS = new Set(['checkbox', 'radio', 'range'])
const TIP_BINDING = /tip(?:Of)?\b/i
/** Its button takes the tooltip that the caller binds on it, and each caller is checked. */
const FALLS_THROUGH = 'src/components/BusyButton.vue'
/** Its bars show their numbers in the panel below, never in a bubble over the chart (STATS-001.64). */
const PANEL_INSTEAD = 'src/components/StatisticsBarPlot.vue'

/** The value of a static attribute. */
const attribute = (node: ElementNode, name: string) => node.props.flatMap((prop) => prop.type === NodeTypes.ATTRIBUTE && prop.name === name ? [prop.value?.content ?? ''] : [])[0]

/** Whether a `<component :is>` may render a native control, which its expression names. */
const rendersControl = (node: ElementNode) => node.tag === 'component' && node.props.some((prop) => prop.type === NodeTypes.DIRECTIVE && prop.arg?.loc.source === 'is' && /'(?:button|a|input|select)'/.test(prop.exp?.loc.source ?? ''))

/** Whether the element is a control that needs a tooltip. */
function isControl(node: ElementNode): boolean {
	if (rendersControl(node)) {
		return true
	}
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

/** Whether a native element's tooltip also stands for the controls in it, as a slider's row does; a component's covers itself only, not the entries of its menu. */
const covers = (node: ElementNode) => hasTip(node) && node.tag === node.tag.toLowerCase()

/** The controls below the nodes that have no tooltip, neither of their own nor of the element around them, as `line tag`; hidden ones are skipped. */
function controlsWithoutTip(nodes: readonly TemplateChildNode[]): string[] {
	return nodes.flatMap((node) => node.type !== NodeTypes.ELEMENT || covers(node) || attribute(node, 'aria-hidden') === 'true'
		? []
		: [...(isControl(node) && !hasTip(node) ? [`${node.loc.start.line} ${node.tag}`] : []), ...controlsWithoutTip(node.children)])
}

/** The top nodes of a component's template. */
const templateOf = (source: string) => parse(source).descriptor.template?.ast?.children ?? []

describe('the controls of the templates', () => {
	// spec: APP-002.15
	it('all have the shared tooltip', () => {
		const files = globSync('src/**/*.vue', { cwd: ROOT }).filter((file) => file !== FALLS_THROUGH && file !== PANEL_INSTEAD)

		const missing = files.flatMap((file) => controlsWithoutTip(templateOf(readFileSync(resolve(ROOT, file), 'utf8'))).map((control) => `${file}:${control}`))

		expect(files.length).toBeGreaterThan(100)
		expect(missing).toEqual([])
	})

	// spec: APP-002.15
	it('are found without a tooltip, with one and as a text field', () => {
		const template = '<button /><NcButton v-bind="tip(name)" /><li role="option" /><input type="text"><input type="range"><NcActionButton v-entry="{ tip: entry.tip }" />'
			+ '<label v-bind="tip(name)"><input type="range"></label><NcActions v-bind="tip(name)"><NcActionLink /></NcActions><button aria-hidden="true" />'
			+ '<component :is="open ? \'button\' : \'span\'" /><component :is="open ? Panel : \'div\'" />'

		expect(controlsWithoutTip(templateOf(`<template>${template}</template>`))).toEqual(['1 button', '1 li', '1 input', '1 NcActionLink', '1 component'])
	})
})
