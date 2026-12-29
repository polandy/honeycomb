// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TipSeams } from '../logic/tooltip.ts'

import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { tipController } from '../logic/tooltip.ts'
import { ENTER_KEY } from './dialog-keys.ts'
import { t } from './l10n.ts'

/** The id of the one tooltip bubble, which controls point at with `aria-describedby`. */
export const TIP_ID = 'honeycomb-tip'

/** A control with a tooltip. */
const TIP = '[data-tip]'

/** A marker whose tap opens its bubble and does nothing else (GRID-001.39). */
const TAP = '[data-tip-tap]'

/** A marker whose bubble shows when the element around it gets the keyboard focus (GRID-001.38). */
const FOCUS_TIP = '[data-tip-focus]'
/** A grid tile, whose keyboard focus shows its marker's bubble (GRID-001.38). */
export const GRID_TILE = '[role="gridcell"]'

/** An area whose controls have faded out and show no tooltip. */
const TIPS_OFF = '[data-tips-off]'
/** Where a control's fading is decided: a faded area, or a dialog, which stays when the view it opened over fades. */
const FADE_SCOPE = `[role="dialog"], ${TIPS_OFF}`

/** An area whose long-press means something else, so its tooltips show on mouse hover only. */
const HOVER_ONLY = '[data-tip-hover-only]'

/** A control that cannot run now (APP-002.14). */
const BLOCKED = '[data-tip-reason]'

/** What a switch draws around its hidden input, which carries the tooltip. */
const SWITCH = '.checkbox-radio-switch'
const WRAPPER = `label, ${SWITCH}`

/** What takes the focus, so it is what a screen reader describes. */
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]'

const DESCRIBED_BY = 'aria-describedby'

/** The keys that run a control. */
const RUN_KEYS: ReadonlySet<string> = new Set([ENTER_KEY, ' '])

/** The pointer type of a mouse, the one pointer that hovers. */
const MOUSE = 'mouse'

/** The one pointer input that scrolls without a press. */
const WHEEL = 'wheel' as const

/** The keys that move the focus; after any other key the app moved it, as when `?` opens a dialog (APP-002.2). */
const MOVE_KEYS = /^(Tab|Arrow.+|Home|End|Page.+)$/

/** The attributes that give a control its tooltip. */
export interface TipAttributes {
	readonly 'data-tip': string
	readonly 'data-tip-key'?: string
	readonly 'data-tip-hover-only'?: ''
	readonly 'data-tip-reason'?: string
	readonly 'aria-disabled'?: true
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

/** The tooltip of a control that cannot run now: its label and why; it keeps the focus and does nothing. Without a reason, the plain tooltip (APP-002.14). */
export function blockedTip(label: string, reason: string | null | undefined, key?: string, hoverOnly = false): TipAttributes {
	return reason === null || reason === undefined
		? tip(label, key, hoverOnly)
		: { ...tip(t('honeycomb', '{label}: {reason}', { label, reason }), undefined, hoverOnly), 'data-tip-reason': reason, 'aria-disabled': true }
}

/** The control with a tooltip that the event target is in, or the input whose switch or label it is in, if any. */
function tipOf(target: EventTarget | null) {
	if (!(target instanceof Element)) {
		return null
	}
	const around = target.closest<HTMLElement>(TIP)
	const wrapper = target.closest(WRAPPER)
	return wrapper === null || (around !== null && wrapper.contains(around)) ? around : wrapper.querySelector<HTMLElement>(TIP) ?? around
}

/** Adds the bubble to the control's descriptions or takes it out, keeping the control's own. */
function describe(anchor: HTMLElement, shown: boolean) {
	const control = anchor.matches(FOCUSABLE) ? anchor : anchor.querySelector(FOCUSABLE) ?? anchor
	const ids = (control.getAttribute(DESCRIBED_BY) ?? '').split(' ').filter((id) => id !== '' && id !== TIP_ID)
	const described = shown ? [...ids, TIP_ID] : ids
	if (described.length === 0) {
		control.removeAttribute(DESCRIBED_BY)
	} else {
		control.setAttribute(DESCRIBED_BY, described.join(' '))
	}
}

/** The element the event target is, if it is one. */
const tapOf = (target: EventTarget | null) => target instanceof Element ? target : null

/** The marker with a bubble that the event target is, is in, or holds, as a focused tile does. */
const focusTipOf = (target: EventTarget | null) => tipOf(target) ?? (target instanceof Element && target.matches(GRID_TILE) ? target.querySelector<HTMLElement>(FOCUS_TIP) : null)

/** Whether the control has faded out with the area it is in, up to its own dialog (APP-002.4). */
const isFaded = (control: HTMLElement) => control.closest(FADE_SCOPE)?.matches(TIPS_OFF) === true

/** The control the event target is in, unless its area has faded out. */
function liveTip(target: EventTarget | null) {
	const found = tipOf(target)
	return found === null || isFaded(found) ? null : found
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
	/** Whether the user, not the app, moves the focus: the last key was one that does. */
	let userMovesFocus = true
	/** Where the mouse was last seen, and whether the page, not the mouse, brought the control now under it. */
	let mouseAt: { x: number, y: number } | null = null
	let cameUnderMouse = false
	/** The control that got the focus with its tooltip, until the next input that can scroll: a scroll before that came from the focus (APP-002.4). */
	let focusedTip: HTMLElement | null = null
	/** Counts the scrolls that moved the control under its shown tooltip. */
	const moves = shallowRef(0)
	const tips = tipController<HTMLElement>(seams, (next) => {
		if (anchor.value !== null) {
			describe(anchor.value, false)
		}
		if (next !== null) {
			describe(next, true)
		}
		anchor.value = next
		tapped.value = false
	})
	const inBubble = (target: EventTarget | null) => target instanceof Node && bubble()?.contains(target) === true
	const observer = new MutationObserver(() => tips.hideIf((shown) => !shown.isConnected || isFaded(shown)))
	let stops: (() => void)[] = []

	/** Notes where the mouse is; returns whether it moved there since the last event. */
	function mouseMoved({ clientX: x, clientY: y }: PointerEvent) {
		const moved = mouseAt === null || mouseAt.x !== x || mouseAt.y !== y
		mouseAt = { x, y }
		return moved
	}

	/** The mouse is over a control: start its tooltip, but only once the mouse itself moved (APP-002.1). */
	function onMouseOver(event: PointerEvent) {
		cameUnderMouse = !mouseMoved(event)
		const next = cameUnderMouse || inBubble(event.target) ? null : liveTip(event.target)
		if (next !== null) {
			tips.hover(next)
		}
	}

	/** The mouse left a control: hide the tooltip, or let the next control take over. */
	function onPointerOut(event: PointerEvent) {
		const from = tipOf(event.target)
		const to = event.relatedTarget
		if (event.pointerType !== MOUSE || (from === null && !inBubble(event.target)) || inBubble(to) || (from !== null && tipOf(to) === from)) {
			return
		}
		if (liveTip(to) === null) {
			tips.leave()
		} else {
			tips.cancelPending()
		}
	}

	/** The control's container scrolled: follow the control when its focus did that, else hide. */
	function onScroll(event: Event) {
		const shown = tips.anchor()
		if (shown === null || !(event.target instanceof Node) || !event.target.contains(shown)) {
			return
		}
		if (shown === focusedTip) {
			moves.value += 1
		} else {
			tips.hide()
		}
	}

	/** A finger or pen went down: start a long-press on a control that has a tooltip. */
	function onPointerDown(event: PointerEvent) {
		pressed = null
		closingTap = false
		const marker = event.pointerType === MOUSE || !event.isPrimary ? null : tapOf(event.target)?.closest<HTMLElement>(TAP) ?? null
		if (marker !== null) {
			pressed = { marker, wasOpen: tips.anchor() === marker }
			return
		}
		if (tapped.value && event.pointerType !== MOUSE) {
			if (inBubble(event.target)) {
				return
			}
			closingTap = true
		}
		const next = event.pointerType === MOUSE || !event.isPrimary ? null : liveTip(event.target)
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
				if (event.pointerType === MOUSE) {
					onMouseOver(event)
				}
			}),
			listen('pointerout', onPointerOut),
			listen('focusin', (event) => {
				const next = focusTipOf(event.target)
				focusedTip = null
				if (next !== null && liveTip(next) !== null) {
					const ringShown = event.target instanceof Element && event.target.matches(':focus-visible') && userMovesFocus
					focusedTip = ringShown ? next : null
					tips.focus(next, ringShown)
				}
			}),
			listen('focusout', (event) => {
				const previous = focusTipOf(event.target)
				if (previous !== null) {
					tips.blur(previous)
				}
			}),
			listen('keydown', (event) => {
				userMovesFocus = MOVE_KEYS.test(event.key)
				focusedTip = null
				const blocked = RUN_KEYS.has(event.key) && tipOf(event.target)?.matches(BLOCKED) === true
				if (blocked || (event.key === 'Escape' && tips.escape())) {
					swallow(event)
				}
			}),
			listen('pointerdown', onPointerDown),
			listen('pointermove', (event) => {
				if (event.pointerType !== MOUSE) {
					tips.pressMove(event.clientX, event.clientY)
				} else if (cameUnderMouse) {
					onMouseOver(event)
				} else {
					mouseMoved(event)
				}
			}),
			listen('pointerup', (event) => {
				if (event.pointerType !== MOUSE && pressed === null && !(tapped.value && inBubble(event.target))) {
					tips.pressEnd()
				}
			}),
			listen('pointercancel', tips.pressCancel),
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
				} else if (tips.takeClick() || tipOf(event.target)?.matches(BLOCKED) === true) {
					swallow(event)
				}
			}),
			// A long-press on a control shows its tooltip, not the browser's menu.
			listen('contextmenu', (event) => {
				if (liveTip(event.target)?.closest(HOVER_ONLY) === null) {
					event.preventDefault()
				}
			}),
			listen(WHEEL, () => {
				focusedTip = null
			}),
			listen('scroll', onScroll),
		]
		observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-tips-off'] })
	})
	onBeforeUnmount(() => {
		stops.forEach((stop) => stop())
		observer.disconnect()
		tips.hide()
	})

	/** What the bubble points at: the control as drawn, the switch around a hidden input. */
	const drawn = (control: HTMLElement) => control.closest(SWITCH) ?? control

	return { anchor, moves, drawn, tapped, hide: tips.hide }
}
