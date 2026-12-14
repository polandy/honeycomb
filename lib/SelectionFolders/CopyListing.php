<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The files of the ticked selection folders and every folder they cover. */
final readonly class CopyListing {
	/**
	 * @param list<FileRow> $rows
	 * @param list<int> $folderIds the ticked folders and their subfolders, which hold no original
	 */
	public function __construct(
		public array $rows,
		public array $folderIds,
	) {
	}
}
