// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The toolbar's count of the open folder set. */
export interface DecidedCount {
	readonly decided: number
	readonly total: number
}

/** The active time a visit takes and books back (STATS-001.39). */
export interface VisitTime {
	readonly take: () => number
	readonly giveBack: (seconds: number) => void
}

/** Whether a decision, delete or move changed the count; a total that grows is a large subtree still being listed (BROWSE-005). */
const isChanged = (from: DecidedCount, to: DecidedCount) => to.total <= from.total && (to.decided !== from.decided || to.total !== from.total)

/** Tells looking from deciding while a folder set shows in Browse, and keeps looking out of the active time (BROWSE-002.13). */
export function useBrowseVisit(time: VisitTime) {
	/** The seconds of the cull before the visit, null outside a visit. */
	let held: number | null = null
	/** Whether a cull may have left seconds not saved yet. */
	let culled = false
	let last: DecidedCount | null = null
	/** How many decisions were recorded when Browse last showed the folder set. */
	let seen = 0
	let decided = false
	/** Whether Browse showed the open folder set. */
	let visited = false

	/** Starts a visit; without a cull before it the seconds so far belong to none. */
	function enter(recorded: number) {
		seen = recorded
		visited = true
		const before = time.take()
		held = culled ? before : 0
		last = null
		decided = false
	}

	/** Ends the visit: its seconds go unless it decided, those of the cull before come back. */
	function leave() {
		if (held === null) {
			return
		}
		if (!decided) {
			time.take()
		}
		time.giveBack(held)
		held = null
	}

	return {
		/** Notes the view the open folder set shows and the decisions recorded so far. */
		show(browse: boolean, recorded: number) {
			if (!browse) {
				leave()
				culled = true
				return
			}
			if (held === null) {
				enter(recorded)
			} else {
				decided ||= recorded > seen
				seen = recorded
			}
		},
		/** Notes a final count shown in Browse and returns whether the visit has decided. */
		counted(count: DecidedCount): boolean {
			decided ||= last !== null && isChanged(last, count)
			last = count
			return decided
		},
		/** Whether a decision was recorded since Browse showed the folder set; false without a visit. */
		decidedSince: (recorded: number) => visited && recorded > seen,
		/** Ends the visit as another folder set opens. */
		end() {
			leave()
			last = null
			visited = false
		},
	}
}
