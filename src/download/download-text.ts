// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DownloadCheck } from '../api/index.ts'

import { formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The toast once the browser has the download: photos, size and the files left out (DOWNLOAD-001.15). */
export function downloadStartedText(check: DownloadCheck): string {
	const started = n('honeycomb', 'Downloading {count} photo · {size}', 'Downloading {count} photos · {size}', check.pictures, { count: formatNumber(check.pictures), size: formatFileSize(check.bytes) }, PLAIN_TEXT)
	if (check.skipped === 0) {
		return started
	}
	return `${started} · ${n('honeycomb', '{count} file left out: not readable', '{count} files left out: not readable', check.skipped, { count: formatNumber(check.skipped) }, PLAIN_TEXT)}`
}

/** The busy trigger's words while the download is checked. */
export function preparingDownloadText(): string {
	return t('honeycomb', 'Preparing the download…')
}

/** The error when not one file of the selection can be read. */
export function nothingReadableText(): string {
	return t('honeycomb', 'None of these photos can be read. Nothing was downloaded.')
}

/** The error when the check failed for any other reason. */
export function downloadFailedText(): string {
	return t('honeycomb', 'Could not start the download. Nothing was downloaded. Try again.')
}
