// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'

/** The parts of a key event the two-photo compare reads. */
export interface KeyPress {
	readonly key: string
	readonly shiftKey: boolean
	readonly ctrlKey: boolean
	readonly metaKey: boolean
	readonly altKey: boolean
}

/** What a key does in the two-photo compare. */
export type CompareCommand =
	| { readonly kind: 'blink' | 'next-view' | 'escape' | 'swap' | 'link' | 'tab' | 'zoom-cycle' | 'winner' | 'next-candidate' | 'info' | 'histogram' | 'clipping' | 'help' | 'undo' | 'peaking' | 'face' | 'eyes' }
	| { readonly kind: 'zoom', readonly factor: number }
	| { readonly kind: 'pan', readonly dx: number, readonly dy: number }
	| { readonly kind: 'flag', readonly flag: Flag }

/** How far an arrow key pans, in CSS pixels, and with Shift. */
export const PAN_STEP = 80
export const PAN_STEP_FAR = 320

/** The zoom factor of + and -. */
export const ZOOM_KEY_FACTOR = 1.25

/** The letter keys, Shift or not. */
const LETTERS: Readonly<Record<string, CompareCommand>> = {
	v: { kind: 'next-view' },
	s: { kind: 'swap' },
	l: { kind: 'link' },
	z: { kind: 'zoom-cycle' },
	p: { kind: 'flag', flag: 'picked' },
	u: { kind: 'flag', flag: 'unflagged' },
	x: { kind: 'flag', flag: 'rejected' },
	w: { kind: 'winner' },
	n: { kind: 'next-candidate' },
	i: { kind: 'info' },
	h: { kind: 'histogram' },
	c: { kind: 'clipping' },
}

/** The letter keys that differ with Shift: plain, then with Shift (SERIES-010.16, SERIES-010.21). */
const SHIFTED_LETTERS: Readonly<Record<string, readonly [CompareCommand | null, CompareCommand]>> = {
	f: [null, { kind: 'peaking' }],
	j: [{ kind: 'face' }, { kind: 'eyes' }],
}

/** Letters that mean nothing with Shift: Shift+S stays free for a later tool. */
const WITHOUT_SHIFT = new Set(['s'])

/** The other keys, Shift or not. */
const KEYS: Readonly<Record<string, CompareCommand>> = {
	' ': { kind: 'blink' },
	Escape: { kind: 'escape' },
	'?': { kind: 'help' },
	'+': { kind: 'zoom', factor: ZOOM_KEY_FACTOR },
	'=': { kind: 'zoom', factor: ZOOM_KEY_FACTOR },
	'-': { kind: 'zoom', factor: 1 / ZOOM_KEY_FACTOR },
}

/** The pan of each arrow: the photo moves the way the arrow points. */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
	ArrowLeft: [1, 0],
	ArrowRight: [-1, 0],
	ArrowUp: [0, 1],
	ArrowDown: [0, -1],
}

/** The commands that write a decision or take one back. */
const DECIDING: Partial<Record<CompareCommand['kind'], true>> = { flag: true, winner: true, 'next-candidate': true, undo: true }

/** Whether the command decides, which a compare that only looks leaves out. */
export const decides = (command: CompareCommand) => DECIDING[command.kind] === true

/** A key with Ctrl or ⌘: Z undoes, / lists the keys. */
function modifiedCommand(press: KeyPress): CompareCommand | null {
	if (press.key === '/') {
		return { kind: 'help' }
	}
	return press.key.toLowerCase() === 'z' && !press.shiftKey ? { kind: 'undo' } : null
}

/** The command of a key press in the two-photo compare, or null for a key it leaves alone. */
export function compareCommand(press: KeyPress): CompareCommand | null {
	if (press.altKey) {
		return null
	}
	if (press.ctrlKey || press.metaKey) {
		return modifiedCommand(press)
	}
	const arrow = ARROWS[press.key]
	if (arrow !== undefined) {
		const step = press.shiftKey ? PAN_STEP_FAR : PAN_STEP
		return { kind: 'pan', dx: arrow[0] * step, dy: arrow[1] * step }
	}
	if (press.key === 'Tab') {
		return press.shiftKey ? null : { kind: 'tab' }
	}
	const letter = press.key.toLowerCase()
	if (Object.hasOwn(SHIFTED_LETTERS, letter)) {
		return SHIFTED_LETTERS[letter]![press.shiftKey ? 1 : 0]
	}
	if (Object.hasOwn(LETTERS, letter) && !(press.shiftKey && WITHOUT_SHIFT.has(letter))) {
		return LETTERS[letter]!
	}
	return Object.hasOwn(KEYS, press.key) ? KEYS[press.key]! : null
}
