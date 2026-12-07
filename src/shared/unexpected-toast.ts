// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ILogger } from '@nextcloud/logger'
import type { App as VueApp } from 'vue'

import { browserSchedule } from './browser-schedule.ts'
import { t } from './l10n.ts'
import { useToast } from './toast.ts'
import { installUnexpectedErrors } from './unexpected-errors.ts'

/** The toast every page shows an unexpected error in, rendered by the app layout. */
export const unexpectedToast = useToast(browserSchedule)

/** Installs the unexpected-error handlers of the page: the log and `unexpectedToast`. */
export function installUnexpectedToast(app: VueApp, logger: ILogger): void {
	installUnexpectedErrors(app, {
		notify: ({ message, action, reference }) => unexpectedToast.showError(message, action, reference === null ? [] : [t('honeycomb', 'Reference: {reference}', { reference })]),
		log: (message, context) => logger.error(message, context),
	})
}
