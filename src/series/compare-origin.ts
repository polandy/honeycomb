// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CompareOrigin } from './compare-two.ts'

import { t } from '../shared/l10n.ts'

/** The head of *More*: where the two-photo compare was opened from, `place` the series' when from the series compare. */
export function compareOriginText(origin: CompareOrigin, place: { readonly position: number, readonly count: number } | null): string {
	return {
		selection: t('honeycomb', 'From a selection of 2'),
		series: t('honeycomb', 'From the series compare · series {position} of {count}', { position: (place?.position ?? 0) + 1, count: place?.count ?? 0 }),
		loupe: t('honeycomb', 'From the loupe'),
		folders: t('honeycomb', 'From Selection folders'),
	}[origin]
}
