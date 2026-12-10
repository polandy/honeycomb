// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyPress } from '../../../src/logic/compare-keys.ts'

import { describe, expect, it } from 'vitest'
import { compareCommand, PAN_STEP, PAN_STEP_FAR, ZOOM_KEY_FACTOR } from '../../../src/logic/compare-keys.ts'

/** A key press without modifiers unless given. */
const press = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...modifiers })

describe('compareCommand', () => {
	// spec: SERIES-010.10
	it('maps the view keys', () => {
		expect(compareCommand(press(' '))).toEqual({ kind: 'blink' })
		expect(compareCommand(press('v'))).toEqual({ kind: 'next-view' })
		expect(compareCommand(press('V', { shiftKey: true }))).toEqual({ kind: 'next-view' })
		expect(compareCommand(press('Escape'))).toEqual({ kind: 'escape' })
		expect(compareCommand(press('s'))).toEqual({ kind: 'swap' })
		expect(compareCommand(press('S', { shiftKey: true }))).toBeNull()
		expect(compareCommand(press('l'))).toEqual({ kind: 'link' })
		expect(compareCommand(press('Tab'))).toEqual({ kind: 'tab' })
		expect(compareCommand(press('Tab', { shiftKey: true }))).toBeNull()
	})

	// spec: SERIES-010.3
	it('maps the zoom keys, Z cycling instead of Space', () => {
		expect(compareCommand(press('z'))).toEqual({ kind: 'zoom-cycle' })
		expect(compareCommand(press('+'))).toEqual({ kind: 'zoom', factor: ZOOM_KEY_FACTOR })
		expect(compareCommand(press('='))).toEqual({ kind: 'zoom', factor: ZOOM_KEY_FACTOR })
		expect(compareCommand(press('-'))).toEqual({ kind: 'zoom', factor: 1 / ZOOM_KEY_FACTOR })
	})

	// spec: SERIES-010.1
	it('pans with the arrows, four times as far with Shift', () => {
		expect(compareCommand(press('ArrowLeft'))).toEqual({ kind: 'pan', dx: PAN_STEP, dy: 0 })
		expect(compareCommand(press('ArrowRight'))).toEqual({ kind: 'pan', dx: -PAN_STEP, dy: 0 })
		expect(compareCommand(press('ArrowUp', { shiftKey: true }))).toEqual({ kind: 'pan', dx: 0, dy: PAN_STEP_FAR })
		expect(compareCommand(press('ArrowDown'))).toEqual({ kind: 'pan', dx: 0, dy: -PAN_STEP })
		expect(PAN_STEP_FAR).toBe(4 * PAN_STEP)
	})

	// spec: SERIES-010.4
	it('maps the decisions and winner mode', () => {
		expect(compareCommand(press('p'))).toEqual({ kind: 'flag', flag: 'picked' })
		expect(compareCommand(press('u'))).toEqual({ kind: 'flag', flag: 'unflagged' })
		expect(compareCommand(press('X', { shiftKey: true }))).toEqual({ kind: 'flag', flag: 'rejected' })
		expect(compareCommand(press('w'))).toEqual({ kind: 'winner' })
		expect(compareCommand(press('n'))).toEqual({ kind: 'next-candidate' })
	})

	// spec: SERIES-010.11, SERIES-010.12, SERIES-010.15
	it('maps the tools and the shortcut list', () => {
		expect(compareCommand(press('i'))).toEqual({ kind: 'info' })
		expect(compareCommand(press('h'))).toEqual({ kind: 'histogram' })
		expect(compareCommand(press('c'))).toEqual({ kind: 'clipping' })
		expect(compareCommand(press('?', { shiftKey: true }))).toEqual({ kind: 'help' })
		expect(compareCommand(press('/', { ctrlKey: true }))).toEqual({ kind: 'help' })
		expect(compareCommand(press('/', { metaKey: true }))).toEqual({ kind: 'help' })
	})

	// spec: SERIES-010.8
	it('undoes with Ctrl or ⌘ Z and leaves other modified keys alone', () => {
		expect(compareCommand(press('z', { ctrlKey: true }))).toEqual({ kind: 'undo' })
		expect(compareCommand(press('Z', { metaKey: true }))).toEqual({ kind: 'undo' })
		expect(compareCommand(press('Z', { ctrlKey: true, shiftKey: true }))).toBeNull()
		expect(compareCommand(press('p', { ctrlKey: true }))).toBeNull()
		expect(compareCommand(press('p', { altKey: true }))).toBeNull()
		expect(compareCommand(press('q'))).toBeNull()
	})

	// spec: SERIES-010.16
	it('turns focus peaking with Shift F only', () => {
		expect(compareCommand(press('F', { shiftKey: true }))).toEqual({ kind: 'peaking' })
		expect(compareCommand(press('f'))).toBeNull()
	})

	// spec: SERIES-010.21
	it('jumps to the next face with J and to its eyes with Shift J', () => {
		expect(compareCommand(press('j'))).toEqual({ kind: 'face' })
		expect(compareCommand(press('J', { shiftKey: true }))).toEqual({ kind: 'eyes' })
	})
})
