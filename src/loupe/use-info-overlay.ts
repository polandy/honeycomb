// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { InfoState } from '../logic/info-overlay/state.ts'
import type { ViewStateApi } from '../settings/view-state-flow.ts'

import { computed, shallowRef } from 'vue'
import { nextInfoState, parseInfoState } from '../logic/info-overlay/state.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The state that shows nothing, which a user who never stepped the overlay has. */
export const INFO_OFF = parseInfoState(null)
export const INFO_HISTOGRAM = 'histogram' satisfies InfoState

/** What the info overlay shows, one state for the loupe and Edit (EDIT-009.7). */
export interface InfoOverlayFlow {
	readonly state: Readonly<Ref<InfoState>>
	/** Shows the next state and stores it for the user. */
	step(): void
}

/** The info overlay's state from the view state; a step made before the answer arrives wins over it. */
export function useInfoOverlay({ viewState }: { readonly viewState: ViewStateApi }): InfoOverlayFlow {
	const stored = shallowRef<InfoState>(INFO_OFF)
	const chosen = shallowRef<InfoState | null>(null)
	const state = computed(() => chosen.value ?? stored.value)
	fireAndLog(viewState.loadViewState().then((answer: unknown) => {
		stored.value = parseInfoState(typeof answer === 'object' && answer !== null && 'info_overlay' in answer ? answer.info_overlay : null)
	}), 'Could not read what the info overlay shows')

	return {
		state,
		step() {
			chosen.value = nextInfoState(state.value)
			fireAndLog(viewState.saveViewState({ info_overlay: chosen.value }), 'Could not save what the info overlay shows')
		},
	}
}
