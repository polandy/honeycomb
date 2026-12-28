// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A row of a photo step 1 tagged. */
export const TAGGED = 'tagged'
/** A row of a copy step 2 moved to the trash bin. */
export const TRASHED = 'trashed'

/** The kinds of run the footer shows (SELFOLDERS-004.14). */
export const STEP_RUN = { SCAN: 'scan', TAG: 'tag', TRASH: 'trash', MOVE: 'move' } as const
export type StepRun = typeof STEP_RUN[keyof typeof STEP_RUN]

/** Before the first run of a step. */
export const IDLE = 'idle'

/** Why a file failed in step 1: `missing` is gone from the user's files, `unlisted` lies in a folder that cannot be read, `unsafe` has a sidecar the server cannot change without a risk. */
export const TAG_FAILURE = { CHANGED: 'changed', READ_ONLY: 'read-only', UNSAVED: 'unsaved', MISSING: 'missing', UNLISTED: 'unlisted', UNSAFE: 'unsafe' } as const
export type TagFailureReason = typeof TAG_FAILURE[keyof typeof TAG_FAILURE]

/** What a tag run does: step 1, or *Remove these tags*. */
export const TAG_MODE = { TAG: 'tag', REMOVE: 'remove' } as const
export type TagMode = typeof TAG_MODE[keyof typeof TAG_MODE]
