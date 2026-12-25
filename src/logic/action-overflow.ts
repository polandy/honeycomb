// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** An action of the selection bar, in the order of its frequency (GRID-003.22). */
export type BarAction = 'flags' | 'rating' | 'label' | 'keepRaw' | 'tags' | 'download' | 'move' | 'copy' | 'delete' | 'series' | 'compare' | 'removeRaws' | 'pasteSettings' | 'export'

/** What the bar shows at one width. */
export interface BarPlan {
	/** Whether the buttons carry their text. */
	labels: boolean
	/** Whether the six stars fold into one button. */
	ratingFolded: boolean
	/** The actions the More menu holds, lowest frequency first. */
	overflow: BarAction[]
}

/** The actions that stay in the bar with one tap at every width. */
export const ALWAYS_IN_BAR: readonly BarAction[] = ['flags', 'rating', 'delete']

/** The copy action, which stays in the bar where the originals are protected (MOVE-006.26). */
const BAR_COPY: BarAction = 'copy'

/** *Paste settings*, which has no button in the bar (EDIT-006.12). */
const PASTE: BarAction = 'pasteSettings'

/** *Export*, which has no button in the bar either (EDIT-008.16). */
const EXPORT: BarAction = 'export'

/** The actions that stand in More at every width. */
const ALWAYS_IN_MORE: readonly BarAction[] = [PASTE, EXPORT]

/** The order in which actions move into More, the rarest first. */
const OVERFLOW_ORDER: readonly BarAction[] = [...ALWAYS_IN_MORE, 'removeRaws', 'series', 'compare', BAR_COPY, 'move', 'download', 'tags', 'keepRaw', 'label']

const GAP = 8
const CHAR_PX = 7
const TEXT_PADDING = 8
/** What a button's border and padding add to its tap target. */
const SLACK = 6
/** The tap target with a touch pointer and with a mouse (GRID-001.19). */
const TOUCH_TARGET = 44
const MOUSE_TARGET = 34

/** The media query of a touch pointer. */
export const COARSE_POINTER = '(pointer: coarse)'

/** How many buttons each action is: the flags are three, the stars six. */
const COUNT: Partial<Record<BarAction, number>> = { flags: 3, rating: 6 }
/** What the visible text of each action holds, in characters. */
const TEXT_CHARS: Partial<Record<BarAction, number>> = { flags: 14, label: 5, keepRaw: 8, tags: 4, download: 8, move: 5, copy: 5, delete: 7, series: 9, compare: 7, removeRaws: 12 }
/** The actions that fold into one button. */
const FOLDABLE: ReadonlySet<BarAction> = new Set<BarAction>(['rating'])

/** The tap target of a pointer. */
export function targetFor(coarse: boolean): number {
	return coarse ? TOUCH_TARGET : MOUSE_TARGET
}

/** The actions the bar offers, without the file actions where an admin protects the originals (ADR 0079), and *Paste settings* and *Export* where the pictures can be edited. */
export function barActions(originalsProtected: boolean, offersPaste = false, offersExport = false): BarAction[] {
	const file: BarAction[] = originalsProtected ? [BAR_COPY] : ['move', BAR_COPY, 'delete']
	return ['flags', 'rating', 'label', 'keepRaw', 'tags', 'download', ...file, 'series', 'compare', ...(originalsProtected ? [] : ['removeRaws' as const]), ...(offersPaste ? [PASTE] : []), ...(offersExport ? [EXPORT] : [])]
}

/** The estimated width of one action in the given state. */
function widthOf(action: BarAction, labels: boolean, folded: boolean, target: number): number {
	const count = folded && FOLDABLE.has(action) ? 1 : (COUNT[action] ?? 1)
	const chars = TEXT_CHARS[action] ?? 0
	return count * (target + SLACK) + (labels && chars > 0 ? chars * CHAR_PX + count * TEXT_PADDING : 0)
}

/** The estimated width of the row for the shown actions, with the More button where one is needed. */
function usedBy(actions: readonly BarAction[], labels: boolean, folded: boolean, target: number, more: boolean): number {
	const widths = actions.map((action) => widthOf(action, labels, folded, target))
	if (more) {
		widths.push(target)
	}
	return widths.reduce((sum, width) => sum + width, 0) + GAP * Math.max(0, widths.length - 1)
}

/** Plans the one-row bar: labels drop, then the stars fold, then the rarest actions move into More (GRID-003.22); *Paste settings* and *Export* are always there. */
export function planActionBar(input: { available: number, present: readonly BarAction[], target: number }): BarPlan {
	const { available, present, target } = input
	const always = ALWAYS_IN_MORE.filter((action) => present.includes(action))
	const buttons = present.filter((action) => !always.includes(action))
	if (available <= 0) {
		return { labels: true, ratingFolded: false, overflow: always }
	}
	for (const [labels, ratingFolded] of [[true, false], [false, false], [false, true]] as const) {
		if (usedBy(buttons, labels, ratingFolded, target, always.length > 0) <= available) {
			return { labels, ratingFolded, overflow: always }
		}
	}
	const overflow: BarAction[] = [...always]
	for (const action of OVERFLOW_ORDER.filter((candidate) => buttons.includes(candidate))) {
		overflow.push(action)
		if (usedBy(present.filter((kept) => !overflow.includes(kept)), false, true, target, true) <= available) {
			break
		}
	}
	return { labels: false, ratingFolded: true, overflow }
}
