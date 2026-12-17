// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The page that sends a flag save and the number of that save among the page's saves (ADR 0116). */
export interface SaveOrder {
	readonly session: string
	readonly seq: number
}
