// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AppVersion } from '../shared/app-version.ts'

import { versionCopyText } from '../shared/app-version.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'

/** Copies the versions for a bug report and tells the user how it went (SETTINGS-001.43). */
export async function copyVersionWithToast(version: AppVersion | null, write: (text: string) => Promise<void>, toast: (message: string) => void, fail: (message: string) => void): Promise<void> {
	try {
		if (version === null) {
			throw new Error('The page names no version.')
		}
		await write(versionCopyText(version))
		toast(t('honeycomb', 'Copied the version'))
	} catch (error) {
		logger.error('Could not copy the version.', { error })
		fail(t('honeycomb', 'Could not copy the version.'))
	}
}
