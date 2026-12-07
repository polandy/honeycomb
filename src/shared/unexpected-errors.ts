// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { App as VueApp } from 'vue'
import type { ToastAction } from './toast.ts'

import { internalRefOf } from './internal-ref.ts'
import { t } from './l10n.ts'

/** What the user is told, and the action that follows it. */
export interface UnexpectedToast {
	readonly message: string
	readonly action: ToastAction
	/** The reference of an internal server answer, for the user to quote. */
	readonly reference: string | null
}

/** The parts of the window the handlers need; a test passes its own. */
export type ErrorTarget = Pick<EventTarget, 'addEventListener'> & { readonly location: Pick<Location, 'reload'> }

/** What `installUnexpectedErrors` needs from its caller. */
export interface UnexpectedErrorSeams {
	readonly notify: (toast: UnexpectedToast) => void
	readonly log: (message: string, context: { error: unknown, info: string }) => void
	/** Takes every counted occurrence with the key of its kind, to report it to the server (APP-001.35). */
	readonly report?: (error: unknown, key: string) => void
	readonly target?: ErrorTarget
}

/** The name of the error a cancelled request raises. */
const ABORT_ERROR = 'AbortError'

/** The identity of an error: its name, message and where it was made (the stack line after the header). */
function errorKey(error: unknown): string {
	if (error instanceof Error) {
		return `${error.name}\n${error.message}\n${error.stack?.split('\n')[1]?.trim() ?? ''}`
	}
	return `non-error\n${String(error)}`
}

/** Shows each distinct unexpected error once, logs it once (APP-001.31) and hands every occurrence to `report`; returns how often each was seen. */
export function installUnexpectedErrors(app: VueApp, { notify, log, report = () => {}, target = window }: UnexpectedErrorSeams): () => ReadonlyMap<string, number> {
	const counts = new Map<string, number>()
	let notifying = false

	/** Counts the error; the first of its kind is logged and shown. */
	function handle(error: unknown, info: string) {
		if (error instanceof Error && error.name === ABORT_ERROR) {
			return
		}
		if (notifying) {
			// eslint-disable-next-line no-console -- the toast cannot report itself
			console.error('Unexpected error while showing an unexpected error', error)
			return
		}
		const key = errorKey(error)
		const seen = counts.get(key) ?? 0
		counts.set(key, seen + 1)
		report(error, key)
		if (seen > 0) {
			return
		}
		log('Unhandled error in the honeycomb UI', { error, info })
		notifying = true
		try {
			notify({
				message: t('honeycomb', 'Something went wrong. Reload the page before you continue.'),
				action: { label: t('honeycomb', 'Reload'), run: () => target.location.reload() },
				reference: internalRefOf(error),
			})
		} catch (failure) {
			// eslint-disable-next-line no-console -- the toast cannot report itself
			console.error('The error toast failed', failure, error)
		} finally {
			notifying = false
		}
	}

	app.config.errorHandler = (error, _instance, info) => handle(error, info)
	target.addEventListener('error', (event) => {
		const { error } = event as ErrorEvent
		// A browser fires an error event without an error for benign cases, e.g. a ResizeObserver loop.
		if (error !== null && error !== undefined) {
			handle(error, 'error event')
		}
	})
	target.addEventListener('unhandledrejection', (event) => handle((event as PromiseRejectionEvent).reason, 'unhandled rejection'))
	return () => counts
}
