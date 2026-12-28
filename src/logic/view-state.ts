// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowsePosition } from './browse-position.ts'
import type { StoredImmichFilters } from './immich-filter-storage.ts'
import type { InfoState } from './info-overlay/state.ts'

/** The loupe's per-user state that is not a setting, kept on the server (ADR 0019). */
export interface ViewState {
	info_panel_open: boolean
	gesture_guide_seen: boolean
	series_hint_seen: boolean
	reject_hint_seen: boolean
	xmp_setup_seen: boolean
}

export type ViewStateKey = keyof ViewState

/** What a write may carry: any boolean key, the year whose year-in-review hint was closed (STATS-001.48) Immich filters per connection (IMMICH-002.32), which settings Copy settings carries (LOUPE-003.12), what the info overlay shows (LOUPE-003.13), the folder of the last export (LOUPE-003.14), and the version whose news was seen (LOUPE-003.15). */
export type ViewStatePatch = Partial<ViewState> & { year_review_hint_closed?: number, immich_filters?: Readonly<Record<string, StoredImmichFilters>>, immich_album_filters?: Readonly<Record<string, StoredImmichFilters>>, browse_position?: BrowsePosition | null, edit_copy_selection?: Readonly<Record<string, boolean>> | null, info_overlay?: InfoState, export_folder?: string | null, whats_new_seen?: string }

/** Each key's stored value, null while it was never stored. */
export type StoredViewState = { [Key in ViewStateKey]: boolean | null }

const VIEW_STATE_KEYS: readonly ViewStateKey[] = ['info_panel_open', 'gesture_guide_seen', 'series_hint_seen', 'reject_hint_seen', 'xmp_setup_seen']

export const DEFAULT_VIEW_STATE: ViewState = { info_panel_open: false, gesture_guide_seen: false, series_hint_seen: false, reject_hint_seen: false, xmp_setup_seen: false }

export const NOTHING_STORED: StoredViewState = { info_panel_open: null, gesture_guide_seen: null, series_hint_seen: null, reject_hint_seen: null, xmp_setup_seen: null }

/** What to apply, write and remove from browser storage once the stored view state is known. */
export interface ViewStatePlan {
	apply: Partial<ViewState>
	upload: Partial<ViewState>
	remove: ViewStateKey[]
}

/** The server's answer with anything but a boolean read as never stored. */
export function parseViewState(answer: unknown): StoredViewState {
	const record = typeof answer === 'object' && answer !== null ? answer as Record<string, unknown> : {}
	const parsed = { ...NOTHING_STORED }
	for (const key of VIEW_STATE_KEYS) {
		const value = record[key]
		parsed[key] = typeof value === 'boolean' ? value : null
	}
	return parsed
}

/** The folder of the last export in a stored view state, an absolute path; null for anything else (LOUPE-003.14). */
export function storedExportFolder(state: unknown): string | null {
	const folder = typeof state === 'object' && state !== null && 'export_folder' in state ? state.export_folder : null
	return typeof folder === 'string' && folder.startsWith('/') ? folder : null
}

/** The version whose news the user saw last, null while never stored (LOUPE-003.15). */
export function storedSeenVersion(state: unknown): string | null {
	const seen = typeof state === 'object' && state !== null && 'whats_new_seen' in state ? state.whats_new_seen : null
	return typeof seen === 'string' ? seen : null
}

/** A value an older version left in browser storage, null unless `true` or `false`. */
export function parseLocalValue(value: string | null): boolean | null {
	return value === 'true' || value === 'false' ? value === 'true' : null
}

/** Per key the stored value wins over a local leftover, a never-stored local value is written once, else the default; `changed` keys stay. */
export function planViewState(stored: StoredViewState, local: StoredViewState, changed: ReadonlySet<ViewStateKey>): ViewStatePlan {
	const plan: ViewStatePlan = { apply: {}, upload: {}, remove: [] }
	for (const key of VIEW_STATE_KEYS.filter((each) => !changed.has(each))) {
		const own = stored[key]
		const left = local[key]
		if (own !== null) {
			plan.apply[key] = own
			if (left !== null) {
				plan.remove.push(key)
			}
		} else if (left !== null) {
			plan.apply[key] = left
			plan.upload[key] = left
		} else {
			plan.apply[key] = DEFAULT_VIEW_STATE[key]
		}
	}
	return plan
}
