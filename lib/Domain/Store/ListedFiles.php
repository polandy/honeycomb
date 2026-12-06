<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\ListedFile;
use OCP\Files\Folder;

/** Reads the listed files of a folder from Nextcloud's file cache a page at a time, without a node per file (ADR 0080). */
interface ListedFiles {
	/**
	 * The photos and sidecars of `$folder` and, with `$subfolders`, of every folder below through every mount inside but hidden, excluded and unreadable ones, page by page.
	 * @param list<string> $excluded user-relative folder paths
	 * @return iterable<int, list<ListedFile>>
	 * @throws \OCP\DB\Exception when the database fails
	 * @throws \OCP\Files\NotPermittedException when a folder may not be listed
	 */
	public function pages(Folder $userFolder, Folder $folder, bool $subfolders, array $excluded): iterable;
}
