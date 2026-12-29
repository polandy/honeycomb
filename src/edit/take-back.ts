// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure, SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { EditChange } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { FreshRead } from '../sidecars/edit-read.ts'
import type { EditContext, EditSaved, PictureEdit } from './edit-context.ts'

import { cachedEdit } from '../logic/edit/cached-edit.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { inOrientation, mergeEdit } from '../logic/xmp/edit-merge.ts'
import { EMPTY_PACKET } from '../logic/xmp/model.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { LOCK_RETRIES, LOCKED, writeEdits } from './edit-save.ts'

/** The editing a paste and its undo write through. */
export type PasteContext = Pick<EditContext, 'read' | 'write' | 'edits' | 'flush' | 'pending' | 'pause'>

/** Why an undo leaves a picture as it is: it was edited after the paste. */
export const CHANGED = 'changed'

/** What an undo of a paste did; `left` still has the paste and can be tried again. */
export interface TakenBack {
	readonly taken: readonly EditChange[]
	readonly skipped: readonly { readonly picture: Picture<ListingEntry>, readonly reason: typeof CHANGED }[]
	readonly failed: readonly SidecarFailure[]
	readonly left: readonly EditChange[]
}

/** What an undo works with. */
interface TakeBackDeps {
	readonly context: PasteContext
	/** Hears of every answered picture. */
	readonly onAnswer: (answer: TakenBack) => void
	/** Asked before each picture. */
	readonly isStopped: () => boolean
}

const FAILED: SidecarFailureReason = 'failed'
/** Why a save made as read fails: the sidecar changed under it. */
export const CHANGED_MEANWHILE: SidecarFailureReason = 'changed'

/** The edit as a sidecar states it, so that one read back equals the one written. */
export const editText = (edit: EditWrite) => cachedEdit(mergeEdit(EMPTY_PACKET, edit))

/** Whether the change turned the photo. */
export const isTurned = ({ before, after }: Omit<EditChange, 'picture'>) => before.orientation !== after.orientation

/** The edit before the change on the photo as it stands now; null when the photo holds another edit by now. */
export function formerEdit(change: EditChange, current: EditWrite): EditWrite | null {
	const states = [change.before, change.after]
	const isTurnedBack = isTurned(change)
	const isKnown = states.some((state) => editText(state) === editText(current)) && (!isTurnedBack || states.some(({ orientation }) => orientation === current.orientation))
	return !isKnown ? null : isTurnedBack ? change.before : inOrientation(change.before, current.orientation)
}

/** The picture's saved edit once no save of it runs, or its failure; `fresh` asks the server. */
export async function readSaved(context: Omit<PasteContext, 'pause'>, picture: Picture<ListingEntry>, fresh?: FreshRead): Promise<EditWrite | SidecarFailure> {
	const failure = (reason: SidecarFailureReason): SidecarFailure => ({ picture, path: (picture.sidecars[0] ?? imageMember(picture)).path, reason })
	try {
		let answer: Awaited<ReturnType<PasteContext['read']>>
		do {
			await context.flush()
			answer = await context.read(picture, fresh)
		} while (context.pending.value > 0)
		return 'edit' in answer ? answer.edit : failure(answer.failed)
	} catch (error) {
		logger.warn('Could not read the saved edit of a photo', { error })
		return failure(navigator.onLine ? FAILED : UNREACHABLE)
	}
}

/** Shows the edit at once and writes it, with the photo's orientation where it `turns`; answers the sidecars that failed and what it did. */
export async function saveEdit(context: PasteContext, change: Omit<PictureEdit, 'orientation'>, turns: boolean, asRead = false): Promise<{ readonly failed: EditSaved['failed'], readonly traces: readonly SidecarTrace[] }> {
	const { picture, edit } = change
	context.edits.put(picture, edit)
	const { failed, traces } = await writeEdits(context.write, [{ ...change, ...(turns ? { orientation: edit.orientation } : {}) }], asRead)
	if (failed.length > 0) {
		context.edits.takeBack(picture, edit)
	} else {
		context.edits.keep(picture, edit)
	}
	return { failed, traces: traces.get(picture) ?? [] }
}

/** Writes the edits before a paste back, one picture at a time; a picture edited since keeps that edit (EDIT-006.12). */
export async function takeBack(changes: readonly EditChange[], { context, onAnswer, isStopped }: TakeBackDeps): Promise<TakenBack> {
	let answer: TakenBack = { taken: [], skipped: [], failed: [], left: [] }
	for (const [index, change] of changes.entries()) {
		if (isStopped()) {
			return { ...answer, left: [...answer.left, ...changes.slice(index)] }
		}
		answer = await takenBack(change, answer, context)
		onAnswer(answer)
	}
	return answer
}

/** How often an undo writes a picture that changes under it. */
const UNDO_WRITES = 2

/** The answer with one more picture: judged by what the server holds, and again by the sidecars that changed under the write or were locked. */
async function takenBack(change: EditChange, answer: TakenBack, context: PasteContext): Promise<TakenBack> {
	const { picture } = change
	const turns = isTurned(change)
	let fresh: FreshRead = {}
	let undone = change.undone ?? []
	/** The change for another try, with what this one did already. */
	const left = () => (undone.length === 0 ? change : { ...change, undone })
	let takesBack = change.traces
	let [changes, locks] = [0, 0]
	while (true) {
		const current = await readSaved(context, picture, fresh)
		if ('reason' in current) {
			if (current.reason === LOCKED && locks++ < LOCK_RETRIES) {
				await context.pause()
				continue
			}
			return { ...answer, failed: [...answer.failed, current], left: [...answer.left, left()] }
		}
		const former = formerEdit(change, current)
		if (former === null) {
			fireAndLog(context.edits.reload(picture), 'read the edit of a photo an undo left')
			return { ...answer, skipped: [...answer.skipped, { picture, reason: CHANGED }] }
		}
		const { failed, traces } = await saveEdit(context, { picture, edit: former, takesBack }, turns, true)
		undone = [...undone, ...traces]
		if (failed.length === 0) {
			return { ...answer, taken: [...answer.taken, { picture, before: turns ? change.after : inOrientation(change.after, current.orientation), after: former, traces: undone }] }
		}
		const isLocked = failed.some(({ reason }) => reason === LOCKED)
		changes += failed.some(({ reason }) => reason === CHANGED_MEANWHILE) ? 1 : 0
		locks += isLocked ? 1 : 0
		if (failed.some(({ reason }) => reason !== CHANGED_MEANWHILE && reason !== LOCKED) || changes === UNDO_WRITES || locks > LOCK_RETRIES) {
			return { ...answer, failed: [...answer.failed, ...failed], left: [...answer.left, left()] }
		}
		if (isLocked) {
			await context.pause()
		}
		const paths = new Set(failed.map(({ path }) => path))
		fresh = { paths }
		// Without the sidecars already written, which a save may have changed meanwhile.
		takesBack = takesBack?.filter(({ path }) => paths.has(path))
	}
}
