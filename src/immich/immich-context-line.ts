// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LoupeContext } from '../logic/context-line.ts'
import type { TimeOption } from '../logic/immich-filters.ts'

import { t } from '../shared/l10n.ts'
import { timeLabel } from './immich-filter-text.ts'

/** The line over the Immich source: *Immich*, then the album or the year and month the time filter shows. */
export function immichContext(time: TimeOption, album: string | null): LoupeContext {
	const source = { label: t('honeycomb', 'Immich'), to: { kind: 'library' } } as const
	if (album !== null) {
		return { segments: [source, { label: t('honeycomb', 'Albums'), to: null }, { label: album, to: { kind: 'grid' } }], state: null }
	}
	switch (time.kind) {
		case 'all':
			return { segments: [{ ...source, to: { kind: 'grid' } }], state: null }
		case 'month':
			return { segments: [source, { label: String(time.year), to: { kind: 'year', year: time.year } }, { label: timeLabel(time), to: { kind: 'grid' } }], state: null }
		default:
			return { segments: [source, { label: timeLabel(time), to: { kind: 'grid' } }], state: null }
	}
}
