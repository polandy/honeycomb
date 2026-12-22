// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef, WatchSource } from 'vue'
import type { StatusFit } from '../logic/loupe-status-fit.ts'

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FIT_SAVE_ICON, FIT_WORDS, settleStatusFit } from '../logic/loupe-status-fit.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

type RowElement = Readonly<ShallowRef<HTMLElement | null>>

/** Whether the row's last control has left the line of its first. */
function wraps(row: HTMLElement): boolean {
	const first = row.firstElementChild as HTMLElement | null
	const last = row.lastElementChild as HTMLElement | null
	return first !== null && last !== null && last.offsetTop > first.offsetTop + first.offsetHeight / 2
}

/**
 * Fits the loupe's title row to its content (LOUPE-001.40): a phone's status line by `fit`, a wider row by
 * turning its flags into icons (`rowIcons`) once it would take a second line.
 */
export function useTitleRowFit(row: RowElement, statusLine: RowElement, folded: Ref<boolean>, texts: WatchSource[]) {
	const fit = ref<StatusFit>(FIT_WORDS)
	const rowIcons = ref(false)
	let fitting = false
	const overflowing = () => statusLine.value !== null && statusLine.value.scrollWidth > statusLine.value.clientWidth

	/** Fits again from the roomiest wording. */
	async function refit() {
		if (fitting || row.value === null || statusLine.value === null) {
			return
		}
		fitting = true
		if (folded.value) {
			rowIcons.value = false
			fit.value = await settleStatusFit(async (candidate) => {
				fit.value = candidate
				await nextTick()
				return overflowing()
			})
		} else {
			rowIcons.value = false
			await nextTick()
			rowIcons.value = wraps(row.value)
			await nextTick()
		}
		fitting = false
	}
	const refitLogged = () => fireAndLog(refit(), 'fit the loupe title row')

	/** A phone's line grows at the save state's own text change and only moves on to the next tighter fit; a wider row fits again. */
	const growth = new MutationObserver(() => {
		if (!fitting && (!folded.value || (fit.value !== FIT_SAVE_ICON && overflowing()))) {
			refitLogged()
		}
	})
	/** The width last fitted to: a height change is the fit's own doing. */
	let width: number | null = null
	/** A test window has no ResizeObserver. */
	const resize = typeof ResizeObserver === 'undefined'
		? null
		: new ResizeObserver(([entry]) => {
			if (entry !== undefined && entry.contentRect.width !== width) {
				width = entry.contentRect.width
				refitLogged()
			}
		})
	onMounted(() => {
		if (row.value !== null) {
			resize?.observe(row.value)
			growth.observe(row.value, { childList: true, subtree: true, characterData: true })
			refitLogged()
		}
	})
	onBeforeUnmount(() => {
		resize?.disconnect()
		growth.disconnect()
	})
	watch([...texts, folded], () => refitLogged())

	return { fit, rowIcons }
}
