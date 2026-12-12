// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InjectionKey } from 'vue'
import type { SourceEntry } from '../logic/listing.ts'
import type { DisplayTurn } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'

import { inject, provide } from 'vue'

/** The turn to show on a picture's image, which the tiles, the loupe and the filmstrip apply (LOUPE-004.2). */
export type TurnOf = (picture: Picture<SourceEntry>) => DisplayTurn

const NO_TURN: DisplayTurn = { css: '', swapsAxes: false }
export const TURN_OF: InjectionKey<TurnOf> = Symbol('turnOf')

/** Makes the turns known to every image below. */
export function provideTurnOf(turnOf: TurnOf): void {
	provide(TURN_OF, turnOf)
}

/** The turns of the app; none where nothing provides them. */
export function useTurnOf(): TurnOf {
	return inject(TURN_OF, () => NO_TURN)
}
