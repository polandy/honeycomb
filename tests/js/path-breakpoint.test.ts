// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { PATH_BUDGET } from '../../src/logic/folder-pairs.ts'
import { usePathBudget } from '../../src/shared/path-breakpoint.ts'

/** The budget the composable gives a window `width` px wide. */
function budgetAt(width: number): number {
	vi.stubGlobal('matchMedia', (query: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(query)![1]), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	let budget = 0
	mount(defineComponent({
		setup() {
			const value = usePathBudget()
			return () => {
				budget = value.value
				return h('div')
			}
		},
	}))
	return budget
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('usePathBudget', () => {
	// spec: DUPLICATES-004.10
	it('gives the phone, tablet and desktop budget at the edges of their widths', () => {
		expect(budgetAt(390)).toBe(PATH_BUDGET.phone)
		expect(budgetAt(767)).toBe(PATH_BUDGET.phone)
		expect(budgetAt(768)).toBe(PATH_BUDGET.tablet)
		expect(budgetAt(1194)).toBe(PATH_BUDGET.tablet)
		expect(budgetAt(1199)).toBe(PATH_BUDGET.tablet)
		expect(budgetAt(1200)).toBe(PATH_BUDGET.desktop)
		expect(budgetAt(1440)).toBe(PATH_BUDGET.desktop)
	})
})
