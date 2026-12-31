// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'

import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { FIT_ICONS } from '../logic/loupe-status-fit.ts'

/** The window's resize event, which fires before the resize observers measure. */
export const WINDOW_RESIZE = 'resize'

/** The steps that move a button into More. */
export const STEP_SHOW_IN_FOLDER = 'show-in-folder'
export const STEP_BUTTONS = 'buttons'
export const STEP_EDIT_BUTTONS = 'edit-buttons'
const STEP_EDIT_CHIPS = 'edit-chips'
/** The step that turns the *Embedded preview* note into an icon. */
export const STEP_EMBEDDED = 'embedded-word'

/**
 * What gives way when the title row would take a second line, in this order (LOUPE-001.51): the
 * *Embedded preview* note, which zooming brings, turns into an icon, whose room is always kept, so
 * zooming moves no button; the flags turn into icons, the save state, the edit chips, the copies chip and the series chip drop
 * their words, *Show in folder* and then the icon buttons move into More, the place keeps only its
 * number, the copies chip leaves for its entry in More, the file kind and the edit chips leave for
 * the info panel, and last the name is cut below 6em.
 */
const ROW_STEPS = [STEP_EMBEDDED, FIT_ICONS, 'save-word', 'edit-words', 'copies', 'series', STEP_SHOW_IN_FOLDER, STEP_BUTTONS, STEP_EDIT_BUTTONS, 'place', 'copies-chip', 'file-kind', STEP_EDIT_CHIPS, 'name'] as const
/** A phone's row has its own layout; only the edit chips can still run out of it. */
const PHONE_STEPS = [STEP_EDIT_CHIPS] as const
const LOUPE = '.photo-loupe'
/** Marks a loupe whose row has no room beside the info panel, so it runs over it (LOUPE-001.51). */
const OVER_PANEL = 'data-row-over-panel'
/** The height of a row over the panel, which starts below it; kept while measuring, else a panel scrolled to its end jumps. */
const ROW_HEIGHT = '--photo-loupe-row-over'
/** Rounding of a fractional box, in pixels. */
const ROUNDING = 0.5
export type RowStep = typeof ROW_STEPS[number]

/** Whether the row's last control has left the line of its first. */
function wraps(row: HTMLElement): boolean {
	const { firstElementChild: first, lastElementChild: last } = row
	return first instanceof HTMLElement && last instanceof HTMLElement && last.offsetTop > first.offsetTop + first.offsetHeight / 2
}

/** Whether the edit chips run out of the box of the name and the path, which wraps nothing. */
function chipsRunOut(row: HTMLElement): boolean {
	const chips = row.querySelector('.edit-chips')
	const box = chips?.parentElement
	return chips !== null && box instanceof HTMLElement && chips.getBoundingClientRect().right > box.getBoundingClientRect().right + ROUNDING
}

/** Hands the keyboard focus of a button that left the row to More, which holds it now. */
function keepFocus(row: HTMLElement): void {
	const focused = document.activeElement
	if (focused instanceof HTMLElement && row.contains(focused) && focused.getClientRects().length === 0) {
		row.querySelector<HTMLElement>(':scope > :last-child button')?.focus({ preventScroll: true })
	}
}

/**
 * Keeps a wider title row on one line: from the whole row on it lets one part after the other give
 * way, by the row's `data-fit` alone, so it is done before the resize observers measure the stage
 * below. Returns what gave way.
 */
export function useRowFit(row: Readonly<ShallowRef<HTMLElement | null>>, folded: Ref<boolean>): Readonly<Ref<readonly RowStep[]>> {
	const given = shallowRef<readonly RowStep[]>([])
	const changed = new MutationObserver(() => fit())
	/** Tries the whole row first; every try lays the row out anew. */
	function fit() {
		const element = row.value
		if (element === null) {
			return
		}
		const order: readonly RowStep[] = folded.value ? PHONE_STEPS : ROW_STEPS
		const overfull = () => (!folded.value && wraps(element)) || chipsRunOut(element)
		let steps = 0
		/** Takes one step after the other, from the whole row on, until the row fits. */
		function giveWay() {
			element!.removeAttribute('data-fit')
			for (steps = 0; steps < order.length && overfull();) {
				steps++
				element!.setAttribute('data-fit', order.slice(0, steps).join(' '))
			}
		}
		const loupe = element.closest<HTMLElement>(LOUPE)
		loupe?.removeAttribute(OVER_PANEL)
		giveWay()
		if (!folded.value && loupe !== null && overfull()) {
			loupe.setAttribute(OVER_PANEL, '')
			giveWay()
			loupe.style.setProperty(ROW_HEIGHT, `${element.offsetHeight}px`)
		} else {
			loupe?.style.removeProperty(ROW_HEIGHT)
		}
		// Its own write is no change to fit again for.
		changed.takeRecords()
		// Lays the last try out now: else the stage's observer can still measure the wrapped row.
		element.getBoundingClientRect()
		keepFocus(element)
		if (steps !== given.value.length || order[0] !== given.value[0]) {
			given.value = order.slice(0, steps)
		}
	}
	/** A panel beside the loupe narrows the row without a window resize; a test window has no ResizeObserver. */
	let size = ''
	const resized = typeof ResizeObserver === 'undefined'
		? null
		: new ResizeObserver(([entry]) => {
				const now = entry === undefined ? size : `${entry.contentRect.width} ${entry.contentRect.height}`
				if (now !== size) {
					size = now
					fit()
				}
			})
	onMounted(() => {
		if (row.value !== null) {
			window.addEventListener(WINDOW_RESIZE, fit)
			changed.observe(row.value, { childList: true, subtree: true, characterData: true })
			resized?.observe(row.value)
			// A row over the panel keeps its width when the panel's changes, which only the loupe's style tells.
			const loupe = row.value.closest(LOUPE)
			if (loupe !== null) {
				changed.observe(loupe, { attributeFilter: ['style'] })
			}
			fit()
		}
	})
	onBeforeUnmount(() => {
		window.removeEventListener(WINDOW_RESIZE, fit)
		changed.disconnect()
		resized?.disconnect()
	})
	return given
}
