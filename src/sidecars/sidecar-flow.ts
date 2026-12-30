// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SavedSidecar, SidecarFailure } from '../logic/sidecar-sync.ts'
import type { XmpTime } from '../logic/xmp/model.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { SidecarApi } from './sidecar-sync-run.ts'

import { computed, ref, shallowRef } from 'vue'
import { t } from '../shared/l10n.ts'
import { useSidecarSync } from './sidecar-sync-run.ts'
import { notWrittenText } from './sidecar-text.ts'

/** The sidecar endpoints and the clock whose time a written sidecar records. */
export interface SidecarFlowApi extends SidecarApi {
	readonly now: () => XmpTime
}

/** The browser's time and UTC offset. */
export function browserNow(): XmpTime {
	const date = new Date()
	return { epochMs: date.getTime(), offsetMinutes: -date.getTimezoneOffset() }
}

/** Writing to sidecars as the user sees it: the toasts and the report (XMP-003.13). */
export function useSidecarFlow(api: SidecarFlowApi, toast: (message: string, action?: ToastAction | null) => void, error: (message: string, action?: ToastAction | null) => void) {
	const report = shallowRef<SidecarFailure[] | null>(null)
	const open = computed(() => report.value !== null)
	const setup = ref(false)
	let savedListener = (_saved: SavedSidecar[]) => {}
	const sync = useSidecarSync(api, api.now, notWritten, (saved) => savedListener(saved))

	/** Hears each save's written sidecars, from then on. */
	function onSaved(listener: (saved: SavedSidecar[]) => void) {
		savedListener = listener
	}

	/** Opens the digiKam setup note at the first saved sidecar, once for the user. */
	function noteSaved(saved: readonly SavedSidecar[], hint: { seen: () => boolean, dismiss: () => void }) {
		if (saved.length > 0 && !hint.seen()) {
			setup.value = true
			hint.dismiss()
		}
	}

	/** Closes the digiKam setup note. */
	function closeSetup() {
		setup.value = false
	}

	/** Says that sidecars were not written, and why. */
	function notWritten(failed: SidecarFailure[]) {
		toastFailed(notWrittenText(failed.map(({ reason }) => reason)), failed)
	}

	/** Shows the error with *Details*, which reports the failures. */
	function toastFailed(message: string, failed: SidecarFailure[]) {
		error(message, {
			label: t('honeycomb', 'Details'),
			run: () => {
				report.value = failed
			},
		})
	}

	/** Closes the report. */
	function close() {
		report.value = null
	}

	return { sync, report, open, close, setup, noteSaved, closeSetup, toast, toastFailed, notWritten, onSaved }
}

/** The sidecar flow of the app. */
export type SidecarFlow = ReturnType<typeof useSidecarFlow>
