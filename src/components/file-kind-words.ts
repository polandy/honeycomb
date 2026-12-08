// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FileKind } from '../logic/pair-badge.ts'

import { PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The file kind in words with its real extensions: "JPG+CR3 pair" or "NEF only" (GRID-001.4). */
export function fileKindWords(kind: FileKind): string {
	return kind.kind === 'pair'
		? t('honeycomb', '{extensions} pair', { extensions: kind.extensions }, undefined, PLAIN_TEXT)
		: t('honeycomb', '{extension} only', { extension: kind.extensions }, undefined, PLAIN_TEXT)
}
