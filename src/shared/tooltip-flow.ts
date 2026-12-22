// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TipSeams } from '../logic/tooltip.ts'

import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { tipController } from '../logic/tooltip.ts'

/** The id of the one tooltip bubble, which controls point at with `aria-describedby`. */
export const TIP_ID = 'honeycomb-tip'

/** A control with a tooltip. */
const TIP = '[data-tip]'

/** A marker whose tap opens its bubble and does nothing else (GRID-001.39). */
const TAP = '[data-tip-tap]'

/** A marker whose bubble shows when the element around it gets the keyboard focus (GRID-001.38). */
const FOCUS_TIP = '[data-tip-focus]'
/** A grid tile, whose keyboard focus shows its marker's bubble (GRID-001.38). */
const TILE = '[role="gridcell"]'

/** An area whose controls have faded out and show no tooltip. */
const TIPS_OFF = '[data-tips-off]'

/** An area whose long-press means something else, so its tooltips show on mouse hover only. */
const HOVER_ONLY = '[data-tip-hover-only]'

/** The attributes that give a control its tooltip. */
export interface TipAttributes {
	readonly 'data-tip': string
	readonly 'data-tip-key'?: string
	readonly 'data-tip-hover-only'?: ''
}

/** The attributes of a marker: its title, the sentence and legend of its state, and the tap and focus hooks (GRID-001.37). */
export function markerTip(title: string, sentence: string, state: string) {
	return { 'data-tip': title, 'data-tip-sentence': sentence, 'data-tip-state': state, 'data-tip-tap': '', 'data-tip-focus': '' }
}

/** The tooltip of a status text, which also opens on a tap and on keyboard focus, having no hover on a phone (BROWSE-002.18). */
export function tapTip(label: string) {
	return { 'data-tip': label, 'data-tip-tap': '', 'data-tip-focus': '' }
}

/** The tooltip of a control: its label and, where it has one, the key cap from the key map; `hoverOnly` keeps a touch press from being a long-press (APP-002.10). */
export function tip(label: string, key?: string, hoverOnly = false): TipAttributes {
	return {
		'data-tip': label,
		...(key === undefined ? {} : { 'data-tip-key': key }),
		...(hoverOnly ? { 'data-tip-hover-only': '' as const } : {}),
	}
}

/** The control with a tooltip that the event target is in, if any. */
const tipOf = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>(TIP) : null

/** The element the event target is, if it is one. */
const tapOf = (target: EventTarget | null) => target instanceof Element ? target : null

/** The marker with a bubble that the event target is, is in, or holds, as a focused tile does. */
const focusTipOf = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>(TIP) ?? (target.matches(TILE) ? target.querySelector<HTMLElement>(FOCUS_TIP) : null) : null

/** The control the event target is in, unless its area has faded out. */
function liveTip(target: EventTarget | null) {
	const found = tipOf(target)
	return found === null || found.closest(TIPS_OFF) !== null ? null : found
}

/** Listens on the window in the capture phase, ahead of the app's own listeners; returns the remover. */
function listen<K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void) {
	window.addEventListener(type, listener, true)
	return () => window.removeEventListener(type, listener, true)
}

/** Drives the app's one tooltip from the page's pointer, focus, key and scroll events (APP-002). */
export function useTooltip(seams: TipSeams, bubble: () => HTMLElement | null) {
	const anchor = shallowRef<HTMLElement | null>(null)
	/** Whether a tap, not the hover or the focus, opened the bubble, so it offers a button to close it. */
	const tapped = shallowRef(false)
	/** The marker a finger went down on, and whether its bubble was open then. */
	let pressed: { marker: HTMLElement, wasOpen: boolean } | null = null
	/** Whether the click now arriving only closed a tap-opened bubble. */
	let closingTap = false
	const tips = tipController<HTMLElement>(seams, (next) => {
		anchor.value?.removeAttribute('aria-describedby')
		next?.setAttribute('aria-describedby', TIP_ID)
		anchor.value = next
		tapped.value = false
	})
	const inBubble = (target: EventTarget | null) => target instanceof Node && bubble()?.contains(target) === true
	const observer = new MutationObserver(() => tips.hideIf((shown) => !shown.isConnected || shown.closest(TIPS_OFF) !== null))
	let stops: (() => void)[] = []

	/** The mouse left a control: hide the tooltip, or let the next control take over. */
	function onPointerOut(event: PointerEvent) {
		const from = tipOf(event.target)
		const to = event.relatedTarget
		if (event.pointerType !== 'mouse' || (from === null && !inBubble(event.target)) || inBubble(to) || (from !== null && tipOf(to) === from)) {
			return
		}
		if (liveTip(to) === null) {
			tips.leave()
		} else {
			tips.cancelPending()
		}
	}

	/** A finger or pen went down: start a long-press on a control that has a tooltip. */
	function onPointerDown(event: PointerEvent) {
		pressed = null
		closingTap = false
		const marker = event.pointerType === 'mouse' || !event.isPrimary ? null : tapOf(event.target)?.closest<HTMLElement>(TAP) ?? null
		if (marker !== null) {
			pressed = { marker, wasOpen: tips.anchor() === marker }
			return
		}
		if (tapped.value && event.pointerType !== 'mouse') {
			if (inBubble(event.target)) {
				return
			}
			closingTap = true
		}
		const next = event.pointerType === 'mouse' || !event.isPrimary ? null : liveTip(event.target)
		tips.pressDown(next?.closest(HOVER_ONLY) === null ? next : null, event.clientX, event.clientY)
	}

	/** Stops the event before it reaches the page. */
	function swallow(event: Event) {
		event.preventDefault()
		event.stopImmediatePropagation()
	}

	onMounted(() => {
		stops = [
			listen('pointerover', (event) => {
				const next = event.pointerType === 'mouse' && !inBubble(event.target) ? liveTip(event.target) : null
				if (next !== null) {
					tips.hover(next)
				}
			}),
			listen('pointerout', onPointerOut),
			listen('focusin', (event) => {
				const next = focusTipOf(event.target)
				if (next !== null && liveTip(next) !== null) {
					tips.focus(next, event.target instanceof Element && event.target.matches(':focus-visible'))
				}
			}),
			listen('focusout', (event) => {
				const previous = focusTipOf(event.target)
				if (previous !== null) {
					tips.blur(previous)
				}
			}),
			listen('keydown', (event) => {
				if (event.key === 'Escape' && tips.escape()) {
					swallow(event)
				}
			}),
			listen('pointerdown', onPointerDown),
			listen('pointermove', (event) => tips.pressMove(event.clientX, event.clientY)),
			listen('pointerup', (event) => {
				if (event.pointerType !== 'mouse' && pressed === null && !(tapped.value && inBubble(event.target))) {
					tips.pressEnd()
				}
			}),
			listen('pointercancel', tips.pressEnd),
			listen('click', (event) => {
				const marker = tapOf(event.target)?.closest<HTMLElement>(TAP) ?? null
				if (marker !== null) {
					swallow(event)
					const reopen = pressed !== null && pressed.marker === marker && !pressed.wasOpen
					pressed = null
					tips.hide()
					if (reopen) {
						tips.show(marker)
						tapped.value = true
					}
				} else if (closingTap) {
					closingTap = false
					swallow(event)
				} else if (tips.takeClick()) {
					swallow(event)
				}
			}),
			// A long-press on a control shows its tooltip, not the browser's menu.
			listen('contextmenu', (event) => {
				if (liveTip(event.target)?.closest(HOVER_ONLY) === null) {
					event.preventDefault()
				}
			}),
			listen('scroll', (event) => tips.hideIf((shown) => event.target instanceof Node && event.target.contains(shown))),
		]
		observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-tips-off'] })
	})
	onBeforeUnmount(() => {
		stops.forEach((stop) => stop())
		observer.disconnect()
		tips.hide()
	})

	return { anchor, tapped, hide: tips.hide }
}
