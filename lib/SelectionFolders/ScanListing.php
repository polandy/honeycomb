<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCP\IUser;

/** Lists the copies of the ticked folders and the photo files the originals are looked for among (SELFOLDERS-002). */
interface ScanListing {
	/**
	 * The path of each folder, in the order given.
	 * @param list<int> $folderIds
	 * @return array<int, string> path by folder id
	 * @throws InvalidRequestException with `bad-file-id` for an id that is no folder of the user
	 */
	public function folders(IUser $user, array $folderIds): array;

	/**
	 * The photo files and sidecars of the folders and their subfolders, grouped into pictures.
	 * @param array<int, string> $folders path by folder id
	 */
	public function copies(IUser $user, array $folders): CopyListing;

	/**
	 * The photo files and sidecars below the library roots, leaving out `$excludedFolderIds`, hidden, shared and external folders.
	 * @param list<int> $excludedFolderIds
	 * @return list<FileRow>
	 */
	public function library(IUser $user, array $excludedFolderIds): array;
}
