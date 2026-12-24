// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The states of the info overlay, in the order it steps through them. */
const STATES = ['off', 'histogram', 'details'] as const

/** What the info overlay shows. */
export type InfoState = typeof STATES[number]

/** The state after `state`: histogram, details, off. */
export function nextInfoState(state: InfoState): InfoState {
	return STATES[(STATES.indexOf(state) + 1) % STATES.length]!
}

/** A stored value as a state, off where it is none. */
export function parseInfoState(value: unknown): InfoState {
	return STATES.find((state) => state === value) ?? 'off'
}
