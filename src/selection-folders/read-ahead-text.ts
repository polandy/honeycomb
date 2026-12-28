// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanPlace } from './selection-folders-api.ts'

import { formatNumber, t } from '../shared/l10n.ts'

/** "Reading ahead for a faster scan: 12,400 of 50,800 files", or that it has not begun yet (SELFOLDERS-002.34). */
export function readAheadText({ done, total }: ScanPlace): string {
	if (total === 0) {
		return t('honeycomb', 'Reading ahead for a faster scan starts soon')
	}
	return t('honeycomb', 'Reading ahead for a faster scan: {done} of {total} files', { done: formatNumber(done), total: formatNumber(total) })
}
