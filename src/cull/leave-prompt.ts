// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ref } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The log text when a confirmed folder switch fails. */
const FOLDER_SET_NOT_SWITCHED = 'Could not open the switched folder set'

/** The writes a folder switch sends first: the flush and the count of failed writes so far. */
export interface SwitchWrites {
	flush(): Promise<void>
	failures(): number
	/** Saves and closes an open edit, saying whether it did; null while none is open (EDIT-004.11). */
	finishOpen?(): Promise<boolean> | null
}

/** Writes that never wait, for a prompt that only leaves. */
const NO_WRITES: SwitchWrites = { flush: async () => undefined, failures: () => 0 }

/** Asks before an in-app leave of the cull while a save is pending, and before a folder switch whose writes failed; Cancel keeps the user where they are (XMP-008.23, .24, .26). */
export function useLeavePrompt(pending: () => number, writes: SwitchWrites = NO_WRITES) {
	const asking = ref(false)
	/** Whether the question follows a failed write rather than a pending one. */
	const failed = ref(false)
	/** The folder switches on their way, their questions included. */
	const switching = ref(0)
	let leave: (() => void) | null = null
	let stay: (() => void) | null = null
	let switches = 0
	/** Settles once the last question of a switch is over: the folder opened, Cancel, or another question. */
	let answer: Promise<void> = Promise.resolve()
	let endAnswer = () => {}

	/** Asks before `go`; `onStay` runs on cancel. */
	function ask(go: () => void, onStay: (() => void) | undefined, afterFailure: boolean) {
		endAnswer()
		leave = go
		stay = onStay ?? null
		failed.value = afterFailure
		asking.value = true
	}

	/** Runs `go` once an open edit is saved, at once without one; `onStay` runs when it could not be saved. */
	function afterEdit(go: () => void, onStay?: () => void) {
		const finishing = writes.finishOpen?.() ?? null
		if (finishing === null) {
			go()
			return
		}
		fireAndLog(finishing.then((finished) => (finished ? go() : onStay?.())), 'Could not leave after saving the open edit')
	}

	/** Runs `go` as `afterEdit` does, or after the user confirmed while a save is pending; `onStay` also runs on cancel. */
	function request(go: () => void, onStay?: () => void) {
		afterEdit(() => leaveOrAsk(go, onStay), onStay)
	}

	/** Runs `go` at once, or asks while a save is pending. */
	function leaveOrAsk(go: () => void, onStay?: () => void) {
		if (pending() === 0) {
			go()
			return
		}
		ask(go, onStay, false)
	}

	/** Asks before the switch `go` after a failed write. */
	function askAfterFailure(go: () => Promise<void>, onStay: (() => void) | undefined) {
		let end = () => {}
		ask(() => fireAndLog(go().finally(end), FOLDER_SET_NOT_SWITCHED), () => {
			onStay?.()
			end()
		}, true)
		answer = new Promise((resolve) => (end = resolve))
		endAnswer = end
	}

	/** Switches as `switchOrAsk` does and counts as switching until the folder is open or the question over (BROWSE-006.16). */
	async function switchFolder(go: () => Promise<void>, onStay?: () => void): Promise<boolean> {
		switching.value++
		try {
			return await switchOrAsk(go, onStay)
		} finally {
			fireAndLog(answer.then(() => switching.value--), FOLDER_SET_NOT_SWITCHED)
		}
	}

	/** Writes what waits at once, then runs `go`; asks only when one of those writes failed, and only the last of overlapping switches goes on. True once `go` settled, false when it asked or was overtaken. */
	async function switchOrAsk(go: () => Promise<void>, onStay?: () => void): Promise<boolean> {
		const switched = ++switches
		const finishing = writes.finishOpen?.() ?? null
		if (finishing !== null && !await finishing) {
			onStay?.()
			return false
		}
		if (switched !== switches) {
			return false
		}
		if (pending() > 0) {
			const before = writes.failures()
			await writes.flush()
			if (switched !== switches) {
				return false
			}
			if (writes.failures() > before) {
				askAfterFailure(go, onStay)
				return false
			}
		}
		await go()
		return true
	}

	/** Ends the question and hands back what it held. */
	function close(): { leave: (() => void) | null, stay: (() => void) | null } {
		const closed = { leave, stay }
		leave = null
		stay = null
		asking.value = false
		failed.value = false
		return closed
	}

	return {
		asking,
		failed,
		request,
		afterEdit,
		switchFolder,
		/** Whether a folder switch is on its way. */
		switching: () => switching.value > 0,
		/** Resolves once no question of a folder switch is open and the folder it chose is listed (BROWSE-006.14). */
		answered: () => answer,
		/** Leaves after the question. */
		confirm: () => close().leave?.(),
		/** Stays in the cull after the question. */
		cancel: () => close().stay?.(),
	}
}
