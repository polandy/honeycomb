// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { GridDoneOffer } from '../../../src/logic/grid-done.ts'

import { doneRow, row } from '../logic/folder-fixtures.ts'

const DOLOMITES = { fileId: 1, path: '/Photos/2026-10-12 Dolomites' }

/** The grid's offer for a Dolomites folder that is not done, 78 of its 120 photos undecided. */
export const OPEN_OFFER: GridDoneOffer = { row: row({ ...DOLOMITES, photos: 120, undecided: 78 }), state: 'open', undecided: 78, total: 120, next: null }

/** The grid's offer for the Dolomites folder done on 2026-11-02 by Andy. */
export const DONE_OFFER: GridDoneOffer = { ...OPEN_OFFER, row: doneRow(DOLOMITES), state: 'done' }
