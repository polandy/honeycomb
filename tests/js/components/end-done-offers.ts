// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EndDoneOffer } from '../../../src/logic/grid-done.ts'

/** The end offer of a Dolomites folder that is not done, 78 of its 120 photos undecided. */
export const OPEN_OFFER: EndDoneOffer = { state: 'open', doneLine: null }

/** The end offer of the Dolomites folder done on 2026-11-02 by Andy. */
export const DONE_OFFER: EndDoneOffer = { state: 'done', doneLine: 'Done 2026-11-02 · by Andy' }
