// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ILogger } from '@nextcloud/logger'
import type { App as VueApp } from 'vue'
import type { SendClientError } from './client-errors.ts'

import { readAppVersion } from './app-version.ts'
import { browserSchedule } from './browser-schedule.ts'
import { createClientErrorReporter } from './client-errors.ts'
import { t } from './l10n.ts'
import { onBrowserPageHide } from './page-hide.ts'
import { useToast } from './toast.ts'
import { installUnexpectedErrors } from './unexpected-errors.ts'

/** The toast every page shows an unexpected error in, rendered by the app layout. */
export const unexpectedToast = useToast(browserSchedule)

/** The page data of the root element: whether to report errors to the server and the app's version (APP-001.37). */
function reportingData(): { enabled: boolean, version: string } {
	const root = document.querySelector<HTMLElement>('[data-client-error-log]')
	return { enabled: root?.dataset.clientErrorLog === 'true', version: readAppVersion()?.honeycomb ?? '' }
}

/** Installs the unexpected-error handlers of the page: the log, `unexpectedToast` and the report to the server log through `send`. */
export function installUnexpectedToast(app: VueApp, logger: ILogger, send: SendClientError): void {
	const report = createClientErrorReporter({
		...reportingData(),
		send,
		onPageHide: onBrowserPageHide,
		log: (message, context) => logger.warn(message, context),
	})
	installUnexpectedErrors(app, {
		report,
		notify: ({ message, action, reference }) => unexpectedToast.showError(message, action, reference === null ? [] : [t('honeycomb', 'Reference: {reference}', { reference })]),
		log: (message, context) => logger.error(message, context),
	})
}
