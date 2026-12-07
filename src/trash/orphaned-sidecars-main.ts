// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createApp } from 'vue'
import OrphanedSidecarsPage from '../components/OrphanedSidecarsPage.vue'
import { listFolders, listOrphanedSidecars, trashOrphanedSidecars } from '../api/index.ts'
import { loadLibraryRoots } from '../api/library-roots.ts'
import { browserPageNavigation } from '../components/page-navigation-browser.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { logger } from '../shared/logger.ts'
import { installUnexpectedToast } from '../shared/unexpected-toast.ts'

const roots = await loadLibraryRoots()
const protectedOriginals = document.getElementById('honeycomb-orphaned-sidecars')?.dataset.protectOriginals === 'true'
const app = createApp(OrphanedSidecarsPage, { seams: { scan: listOrphanedSidecars, trash: trashOrphanedSidecars, wait: waitSeconds(browserSchedule), now: () => performance.now() }, listFolders, roots, navigation: browserPageNavigation, protectedOriginals })
installUnexpectedToast(app, logger)
app.mount('#honeycomb-orphaned-sidecars')
