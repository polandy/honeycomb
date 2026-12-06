// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { t } from './l10n.ts'

/** Why no delete or move is offered, and why the server refused one (DELETE-002.37, .38). */
export function originalsProtectedText(): string {
	return t('honeycomb', 'Deleting and moving is turned off by the administrator.')
}
