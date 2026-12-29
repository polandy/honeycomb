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
	 * @throws LibraryTooLargeException before a file is listed when they hold more than `$limit`
	 */
	public function copies(IUser $user, array $folders, ?int $limit = null): CopyListing;

	/**
	 * The photo files and sidecars below the library roots, leaving out `$excludedFolderIds`, hidden, shared and external folders.
	 * @param list<int> $excludedFolderIds
	 * @return list<FileRow>
	 */
	public function library(IUser $user, array $excludedFolderIds): array;

	/**
	 * The folders of `library()` in blocks of about `$files` files, outward from the selection folders (SELFOLDERS-002.45).
	 * @param list<int> $excludedFolderIds
	 * @param array<int, string> $folders the selection folders' paths
	 * @return list<LibraryBlock>
	 */
	public function blocks(IUser $user, array $excludedFolderIds, array $folders, int $files): array;

	/** @return list<FileRow> the rows of `library()` in the block's folders, folder by folder */
	public function blockRows(IUser $user, LibraryBlock $block): array;
}
