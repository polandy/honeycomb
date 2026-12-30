// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ILogger } from '@nextcloud/logger'
import type { App as VueApp } from 'vue'

import { createApp } from 'vue'
import App from './App.vue'
import { reportClientError } from '../api/index.ts'
import { provideLastTap } from '../shared/opening-tap.ts'
import { installUnexpectedToast } from '../shared/unexpected-toast.ts'

/** The focus trap's error for a modal that left the page before its opening fade ended. */
const VANISHED_MODAL = /^`fallbackFocus` was specified but was not a node/

/** Creates the honeycomb Vue app; an error that reaches Vue goes to the given logger. */
export function createHoneycombApp(logger: ILogger): VueApp {
	const app = createApp(App)
	provideLastTap(app)
	installUnexpectedToast(app, logger, reportClientError)
	const handleUnexpected = app.config.errorHandler!
	app.config.errorHandler = (error, instance, info) => {
		if (error instanceof Error && VANISHED_MODAL.test(error.message)) {
			logger.debug('A dialog was closed while it opened, its focus trap is skipped', { error })
			return
		}
		handleUnexpected(error, instance, info)
	}
	return app
}
