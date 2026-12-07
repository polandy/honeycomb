// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getFirstDay } from '@nextcloud/l10n'
import { createApp } from 'vue'
import StatisticsPage from '../components/StatisticsPage.vue'
import { listAllLibraryFolders, loadSettings, loadStatistics, reportClientError, saveViewState } from '../api/index.ts'
import { browserPageNavigation } from '../components/page-navigation-browser.ts'
import { browserLocation } from '../shared/browser-location.ts'
import { logger } from '../shared/logger.ts'
import { installUnexpectedToast } from '../shared/unexpected-toast.ts'

const app = createApp(StatisticsPage, { seams: { loadStatistics, loadLibraryFolders: listAllLibraryFolders, loadSettings, saveViewState, firstWeekDay: getFirstDay, location: browserLocation }, navigation: browserPageNavigation })
installUnexpectedToast(app, logger, reportClientError)
app.mount('#honeycomb-statistics')
