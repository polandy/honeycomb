// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ViewStateApi } from '../settings/view-state-flow.ts'
import type { News } from './news.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { storedSeenVersion } from '../logic/view-state.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { everyRelease, headingOf, newsAfterUpdate, readWhatsNew } from './news.ts'

/** The text of `whatsnew.md` and the installed version, null while the page does not name it. */
export interface ReleaseText {
	readonly source: string
	readonly running: string | null
}

/** What the notice reads of the app shell. */
export interface WhatsNewContext {
	readonly release: ReleaseText
	readonly viewState: ViewStateApi
	/** Whether *Folders* shows its rows and nothing waits for the user there. */
	readonly calm: () => boolean
	readonly folderOpen: () => boolean
	/** Whether Settings is open at *About*, which has the full list. */
	readonly listOpen: () => boolean
	readonly openList: () => void
	readonly announce: (text: string) => void
}

/** The navigation, whose drawer closes on its own Escape. */
const NAVIGATION = '.app-navigation'

/** The notice of what is new after an update, shown until the user leaves it, and the full list for *About* (APP-007). */
export function useWhatsNew(context: WhatsNewContext) {
	const whatsNew = readWhatsNew(context.release.source)
	const running = context.release.running ?? ''
	const news = shallowRef<News>({ sections: [], seen: null })
	const waiting = computed(() => news.value.sections.length > 0)
	const shown = computed(() => waiting.value && context.calm())
	const wasShown = ref(false)

	/** Stores the seen version; a failed write shows the news again on the next visit. */
	const store = (seen: string) => fireAndLog(context.viewState.saveViewState({ whats_new_seen: seen }), 'Could not store the seen version')

	/** Ends the notice and stores its version, once. */
	function leave() {
		if (waiting.value && news.value.seen !== null) {
			const { seen } = news.value
			news.value = { sections: [], seen }
			store(seen)
		}
	}

	/** Reads what the user saw last; with nothing to show the running version counts as seen at once. */
	async function load() {
		const stored = storedSeenVersion(await context.viewState.loadViewState())
		const next = newsAfterUpdate(whatsNew, running, stored)
		news.value = next
		if (next.sections.length === 0 && next.seen !== null && next.seen !== stored) {
			store(next.seen)
		}
	}
	fireAndLog(load(), 'Could not read the seen version')

	watch(shown, (now) => {
		if (now && !wasShown.value) {
			wasShown.value = true
			context.announce(t('honeycomb', 'What\'s new in honeycomb {version}: {points}', { version: running, points: news.value.sections[0]!.points.map(headingOf).join(', ') }))
		}
	})
	watch(context.folderOpen, (open) => open && wasShown.value && leave())
	watch(() => waiting.value && context.listOpen(), (open) => open && leave())

	return {
		/** The props and listeners of `WhatsNewCard`, bound in one `v-bind`. */
		notice: computed(() => ({
			shown: shown.value,
			sections: news.value.sections,
			version: running,
			onClose: leave,
			onMore: () => {
				leave()
				context.openList()
			},
		})),
		/** Every release up to the running one, for *About*. */
		releases: everyRelease(whatsNew, running),
		/** Escape closes the notice while it shows; false leaves the key to the navigation. */
		escape: () => {
			if (!shown.value || document.activeElement?.closest(NAVIGATION)) {
				return false
			}
			leave()
			return true
		},
	}
}
