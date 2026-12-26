// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Why an unfinished scan does not go on: its run failed, the server does not answer, or it was left without a run. */
export const BREAK = { FAILED: 'failed', LOST: 'lost', INTERRUPTED: 'interrupted' } as const
/** One of the reasons in `BREAK`. */
export type BreakReason = typeof BREAK[keyof typeof BREAK]

/** What the user asks of a run that is on or broke; each names its server call. */
export const SCAN_ASK = { PAUSE: 'pause', RESUME: 'resume', STOP: 'stop' } as const
/** One of the asks in `SCAN_ASK`. */
export type ScanAsk = typeof SCAN_ASK[keyof typeof SCAN_ASK]

/** A failure the server's state does not tell: the start did not get through, or no request does. */
export const TROUBLE = { START: 'start', LOST: 'lost' } as const
/** One of the failures in `TROUBLE`. */
export type Trouble = typeof TROUBLE[keyof typeof TROUBLE]
