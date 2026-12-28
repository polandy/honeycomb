// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FoldersHome } from '../folders/folders-home.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { StripJob } from '../shared/jobs.ts'
import type { RejectsStep } from '../trash/library-rejects-flow.ts'
import type { WhatsNewContext } from '../whatsnew/whats-new-flow.ts'
import type { useAppDialogs } from './app-dialogs.ts'
import type { useLibraryCleanup } from './app-library-cleanup.ts'

import { ABOUT_SECTION } from '../settings/sections.ts'
import { statusRegion } from '../shared/status-region.ts'
import { RAWS_STEP } from '../trash/library-raws-flow.ts'
import { useWhatsNew } from '../whatsnew/whats-new-flow.ts'

const REJECTS_CLOSED: RejectsStep = 'closed'

/** What the app shell gives the notice of what is new. */
export interface AppWhatsNewDeps extends Pick<WhatsNewContext, 'release' | 'viewState'> {
	readonly dialogs: ReturnType<typeof useAppDialogs>
	readonly home: FoldersHome
	readonly folderSet: () => FolderSet | null
	/** Whether another screen or a dialog of the shell stands over *Folders*. */
	readonly covered: () => boolean
	/** The jobs that show a strip at the foot of the page. */
	readonly strips: readonly { readonly phase: { readonly value: unknown }, readonly hidden: StripJob['hidden'] }[]
	/** The dialogs of *Folders* itself. */
	readonly cleanup: ReturnType<typeof useLibraryCleanup>
}

/** The notice of what is new, on *Folders* once its rows are read and nothing waits for the user (APP-007.12). */
export function useAppWhatsNew({ release, viewState, dialogs, home, folderSet, covered, strips, cleanup }: AppWhatsNewDeps) {
	const { settingsOpen, settingsSection, connectionOpen, shortcutsOpen, openSettings } = dialogs
	const asked = () => settingsOpen.value || connectionOpen.value || shortcutsOpen.value || cleanup.rejects.step.value !== REJECTS_CLOSED || cleanup.raws.step.value !== RAWS_STEP.closed || cleanup.folderDelete.asking.value !== null
	const stripShown = () => strips.some(({ phase, hidden }) => phase.value !== null && !hidden.value)
	return useWhatsNew({
		release,
		viewState,
		calm: () => home.shown.value && home.roots.value.length > 0 && home.settled.value && !home.failed.value && !covered() && !asked() && !stripShown(),
		folderOpen: () => folderSet() !== null && !home.shown.value,
		listOpen: () => settingsOpen.value && settingsSection.value === ABOUT_SECTION,
		openList: () => openSettings(ABOUT_SECTION),
		announce: statusRegion.announce,
	})
}
