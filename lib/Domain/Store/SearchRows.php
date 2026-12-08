<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchRow;
use OCP\Files\Folder;

/** Reads the folders and listed files a search walks from Nextcloud's file cache (SEARCH-004, ADR 0092). */
interface SearchRows {
	/**
	 * `$start` and every folder below it through the storages mounted inside, hidden ones left out, in no order; an unreadable folder or mount without the folders below it.
	 * @return list<SearchFolder>
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function folders(Folder $userFolder, Folder $start): array;

	/**
	 * The number of listed files in each folder of `$folderIds` that holds any.
	 * @param list<int> $folderIds
	 * @return array<int, int> by folder id
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function counts(array $folderIds): array;

	/**
	 * The listed files of the folders `$folderIds`, in no order.
	 * @param list<int> $folderIds
	 * @return list<SearchRow>
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function files(array $folderIds): array;

	/**
	 * At most `$limit` listed files of the folder `$folderId` named after `$after`, by name.
	 * @return list<SearchRow>
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function filesAfter(int $folderId, string $after, int $limit): array;
}
