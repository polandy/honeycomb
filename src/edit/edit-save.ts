// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { EditContext, EditSaved, PictureEdit } from './edit-context.ts'

import { imageMember } from '../logic/image-tiers.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { logger } from '../shared/logger.ts'

const NOT_WRITTEN: SidecarFailureReason = 'failed'
/** The reason of a sidecar another process is writing to. */
export const LOCKED: SidecarFailureReason = 'locked'
/** How often an undo tries a locked sidecar again. */
export const LOCK_RETRIES = 3
const LOCK_PAUSE_MS = 500

/** Waits before a locked sidecar is tried again. */
export const lockPause = () => new Promise<void>((resolve) => void browserSchedule(resolve, LOCK_PAUSE_MS))

/** Writes the edits and answers what failed and what they did to the sidecars; a write that breaks off counts as failed on the server, for every picture. */
export async function writeEdits(write: EditContext['write'], changes: readonly PictureEdit[], asRead = false): Promise<EditSaved> {
	try {
		return await write(changes, asRead)
	} catch (error) {
		logger.error('Could not write the edit', { error })
		const failed = changes.flatMap(({ picture }) => {
			const paths = picture.sidecars.length > 0 ? picture.sidecars : [imageMember(picture)]
			return paths.map(({ path }) => ({ picture, path, reason: NOT_WRITTEN }))
		})
		return { failed, traces: new Map() }
	}
}

/** Takes saves back, and again after a `pause` for the pictures with a locked sidecar; an edit written whole is not tried again, as it would undo a save made meanwhile (EDIT-004.22). */
export async function writeTakingBack(write: EditContext['write'], changes: readonly PictureEdit[], pause: EditContext['pause']): Promise<EditSaved> {
	let { failed, traces } = await writeEdits(write, changes)
	for (let retry = 0; retry < LOCK_RETRIES; retry++) {
		const left = failed
		const again = changes.filter(({ picture, takesBack }) => takesBack !== undefined && left.some((each) => each.picture === picture && each.reason === LOCKED))
			// Without the sidecars already written, which a save may have changed meanwhile.
			.map((change) => ({ ...change, takesBack: change.takesBack?.filter(({ path }) => left.some((each) => each.picture === change.picture && each.path === path)) }))
		if (again.length === 0) {
			break
		}
		await pause()
		const next = await writeEdits(write, again)
		const retried = new Set(again.map(({ picture }) => picture))
		failed = [...left.filter(({ picture }) => !retried.has(picture)), ...next.failed]
		traces = joinedTraces(traces, next.traces)
	}
	return { failed, traces }
}

/** What both writes did to each picture's sidecars, in order. */
function joinedTraces(first: EditSaved['traces'], second: EditSaved['traces']): EditSaved['traces'] {
	const joined = new Map<Parameters<EditSaved['traces']['get']>[0], readonly SidecarTrace[]>(first)
	second.forEach((traces, picture) => joined.set(picture, [...(joined.get(picture) ?? []), ...traces]))
	return joined
}
