// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Folder } from '../api/index.ts'

import { n } from '@nextcloud/l10n'
import { rowPictures } from '../logic/folder-tree.ts'
import { formatNumber, PLAIN_TEXT } from '../shared/l10n.ts'

/** The picture count of a folder row, shown and spoken; null when it holds none or is unknown. */
export function pictureCount(folder: Folder, expanded: boolean) {
	const files = rowPictures(folder, expanded)
	if (files === null) {
		return null
	}
	const vars = { count: formatNumber(files.count) }
	return {
		shown: files.approximate ? `~${vars.count}` : vars.count,
		spoken: files.approximate
			? n('honeycomb', 'about {count} photo with subfolders', 'about {count} photos with subfolders', files.count, vars, PLAIN_TEXT)
			: files.below
				? n('honeycomb', '{count} photo with subfolders', '{count} photos with subfolders', files.count, vars, PLAIN_TEXT)
				: n('honeycomb', '{count} photo', '{count} photos', files.count, vars, PLAIN_TEXT),
	}
}
