// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BarAction } from '../../../src/logic/action-overflow.ts'

import { describe, expect, it } from 'vitest'
import { ALWAYS_IN_BAR, barActions, planActionBar } from '../../../src/logic/action-overflow.ts'

const ALL: readonly BarAction[] = ['flags', 'rating', 'label', 'keepRaw', 'tags', 'download', 'move', 'copy', 'delete', 'series', 'compare', 'removeRaws']
const plan = (available: number, present: readonly BarAction[] = ALL, target = 44) => planActionBar({ available, present, target })

describe('planActionBar', () => {
	// spec: GRID-003.22
	it('keeps every action, with labels and the star row, where the bar is wide', () => {
		expect(plan(1900)).toEqual({ labels: true, ratingFolded: false, overflow: [] })
	})
	// spec: GRID-003.22
	it('shows every action inline whilst the width is unknown', () => {
		expect(plan(0)).toEqual({ labels: true, ratingFolded: false, overflow: [] })
	})
	// spec: GRID-003.22
	it('drops the labels first, then folds the rating, then fills More lowest first', () => {
		const steps = [1900, 1366, 1100, 900, 800, 760, 720, 680, 640, 600, 500, 420, 390, 300].map((width) => plan(width))
		const seen = steps.map((step) => (step.overflow.length > 0 ? 3 : step.ratingFolded ? 2 : step.labels ? 0 : 1))

		expect(seen).toEqual([...seen].sort((a, b) => a - b))
		expect(new Set(seen)).toEqual(new Set([0, 1, 2, 3]))
	})
	// spec: GRID-003.22
	it('moves the rarest action first and never the always-visible ones', () => {
		const sizes = [] as BarAction[][]
		for (let width = 1400; width >= 200; width -= 10) {
			const { overflow } = plan(width)
			sizes.push([...overflow])
			for (const kept of ALWAYS_IN_BAR) {
				expect(overflow).not.toContain(kept)
			}
		}
		const order = ['removeRaws', 'series', 'compare', 'copy', 'move', 'download', 'tags', 'keepRaw', 'label']
		for (const overflow of sizes) {
			expect(overflow).toEqual(order.slice(0, overflow.length))
		}
		expect(sizes.at(-1)).toEqual(order)
	})
	// spec: MOVE-006.26
	it('keeps Copy in the plan where the originals are protected, as it leaves them as they are', () => {
		expect(barActions(true)).toContain('copy')
		expect(barActions(true)).not.toContain('move')
		expect(barActions(false).indexOf('copy')).toBe(barActions(false).indexOf('move') + 1)
	})
	// spec: MOVE-006.26
	it('moves Copy into More right before Move', () => {
		const widths = [...Array(1400).keys()].map((index) => plan(1400 - index).overflow)
		const withCopy = widths.find((overflow) => overflow.includes('copy'))!

		expect(withCopy.at(-1)).toBe('copy')
		expect(withCopy).not.toContain('move')
		expect(widths.find((overflow) => overflow.includes('move'))).toContain('copy')
	})
	// spec: GRID-003.22
	it('needs less width with a mouse than with a finger', () => {
		const width = (target: number) => [...Array(1700).keys()].slice(1).find((available) => plan(available, ALL, target).overflow.length === 0)!

		expect(width(34)).toBeLessThan(width(44))
	})
	// spec: GRID-003.22
	it('plans only the actions that are offered, as protected originals leave out Move and Delete', () => {
		const present = ALL.filter((action) => action !== 'move' && action !== 'delete')

		expect(plan(390, present).overflow).not.toContain('move')
		expect(plan(1900, present)).toEqual({ labels: true, ratingFolded: false, overflow: [] })
	})
	// spec: GRID-003.22
	it('fits one row at 390 px: the bar holds the flags, the rating button and Delete, More holds the rest', () => {
		const phone = plan(390 - 16)

		expect(phone.ratingFolded).toBe(true)
		expect(phone.labels).toBe(false)
		expect(phone.overflow.length).toBeGreaterThan(0)
		expect(phone.overflow).not.toContain('delete')
	})
	// spec: EDIT-006.12, GRID-003.22
	it('holds Paste settings in More at every width, first, and counts the room of More', () => {
		const present = barActions(false, true)
		const widest = [...Array(1900).keys()].map((index) => plan(1900 - index, present))

		expect(plan(1900, present)).toEqual({ labels: true, ratingFolded: false, overflow: ['pasteSettings'] })
		expect(plan(0, present).overflow).toEqual(['pasteSettings'])
		expect(widest.every(({ overflow }) => overflow[0] === 'pasteSettings')).toBe(true)
		expect(plan(300, present).overflow).toEqual(['pasteSettings', 'removeRaws', 'series', 'compare', 'copy', 'move', 'download', 'tags', 'keepRaw', 'label'])
		const least = (actions: readonly BarAction[]) => [...Array(1900).keys()].slice(1).find((available) => plan(available, actions).labels)!
		expect(least(present) - least(ALL)).toBe(44 + 8)
	})
	// spec: EDIT-006.12
	it('offers Paste settings where the pictures can be edited, also with protected originals', () => {
		expect(barActions(false)).not.toContain('pasteSettings')
		expect(barActions(true, true)).toContain('pasteSettings')
	})
	// spec: EDIT-008.16, GRID-003.22
	it('holds Export in More at every width, after Paste settings, and gives it no button', () => {
		const present = barActions(false, true, true)

		expect(plan(1900, present)).toEqual({ labels: true, ratingFolded: false, overflow: ['pasteSettings', 'export'] })
		expect(plan(0, present).overflow).toEqual(['pasteSettings', 'export'])
		expect(plan(300, present).overflow.slice(0, 3)).toEqual(['pasteSettings', 'export', 'removeRaws'])
		expect(barActions(false, true)).not.toContain('export')
		expect(barActions(true, false, true)).toContain('export')
	})
})
