// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Why an unfinished scan does not go on: its run failed, the server does not answer, or it was left without a run. */
export const BREAK = { FAILED: 'failed', LOST: 'lost', INTERRUPTED: 'interrupted' } as const
/** One of the reasons in `BREAK`. */
export type BreakReason = typeof BREAK[keyof typeof BREAK]
