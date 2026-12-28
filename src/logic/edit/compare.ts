// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from './schema.ts'

import { neutral } from './schema.ts'

/** What holds *Before* down. */
export type HoldSource = 'keyboard' | 'button' | 'photo'

/** Nothing held. */
export const NO_HOLD: ReadonlySet<HoldSource> = new Set()

/** The hold once the source went down or came up; *Before* shows while any source is down. */
export function withHold(hold: ReadonlySet<HoldSource>, source: HoldSource, isDown: boolean): ReadonlySet<HoldSource> {
	const next = new Set(hold)
	if (isDown) {
		next.add(source)
	} else {
		next.delete(source)
	}
	return next
}

/** The unedited settings of the picture's own source, in the edit's crop. */
export function beforeOf(settings: EditSettings, source: SourceFacts): EditSettings {
	return { ...neutral(source), crop: settings.crop }
}

/** The column of the split on a width, `position` being its share from 0 to 1. */
export function splitAt(position: number, width: number): number {
	return Math.min(1, Math.max(0, position)) * width
}
