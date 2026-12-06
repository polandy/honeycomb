// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What the estimate of a pass rests on; `final` is false while the total is still a lower bound. */
export interface EtaInput {
	readonly done: number
	readonly total: number
	readonly activeSeconds: number
	readonly final: boolean
}

/** The seconds a pass still takes at its pace so far, or `null` without a pace or anything left (SERIES-004.23). */
export function etaSeconds({ done, total, activeSeconds, final }: EtaInput): number | null {
	if (!final || done <= 0 || done >= total) {
		return null
	}
	return Math.ceil(activeSeconds / done * (total - done))
}
