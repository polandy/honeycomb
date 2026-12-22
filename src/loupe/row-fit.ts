// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'

import { onBeforeUnmount, onMounted } from 'vue'
import { FIT_ICONS } from '../logic/loupe-status-fit.ts'

/** The window's resize event, which fires before the resize observers measure. */
export const WINDOW_RESIZE = 'resize'

/** Whether the row's last control has left the line of its first. */
function wraps(row: HTMLElement): boolean {
	const { firstElementChild: first, lastElementChild: last } = row
	return first instanceof HTMLElement && last instanceof HTMLElement && last.offsetTop > first.offsetTop + first.offsetHeight / 2
}

/**
 * Turns a wider title row's flags into icons once it would take a second line (LOUPE-001.40), by its
 * `data-fit` alone: it is done before the resize observers measure the stage below.
 */
export function useRowFit(row: Readonly<ShallowRef<HTMLElement | null>>, folded: Ref<boolean>): void {
	/** Tries the words first, then the icons. */
	function fit() {
		const element = row.value
		if (element === null) {
			return
		}
		console.log(`PROBE fit ${element.getBoundingClientRect().width}x${element.getBoundingClientRect().height} ${element.getAttribute('data-fit')} folded ${folded.value}`)
		element.removeAttribute('data-fit')
		if (!folded.value && wraps(element)) {
			element.setAttribute('data-fit', FIT_ICONS)
			// Lays the icons out now: else the stage's observer can still measure the wrapped row.
			element.getBoundingClientRect()
		}
	}
	const changed = new MutationObserver(fit)
	/** A panel beside the loupe narrows the row without a window resize; a test window has no ResizeObserver. */
	let width: number | null = null
	const resized = typeof ResizeObserver === 'undefined'
		? null
		: new ResizeObserver(([entry]) => {
				if (entry !== undefined && entry.contentRect.width !== width) {
					width = entry.contentRect.width
					fit()
				}
			})
	onMounted(() => {
		if (row.value !== null) {
			window.addEventListener(WINDOW_RESIZE, fit)
			changed.observe(row.value, { childList: true, subtree: true, characterData: true })
			resized?.observe(row.value)
			fit()
		}
	})
	onBeforeUnmount(() => {
		window.removeEventListener(WINDOW_RESIZE, fit)
		changed.disconnect()
		resized?.disconnect()
	})
}
