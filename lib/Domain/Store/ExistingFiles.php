<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Tells which file ids still have a file, in the trash bin or not. */
interface ExistingFiles {
	/**
	 * The ids of `$fileIds` that still have a file cache row.
	 * @param list<int> $fileIds
	 * @return list<int>
	 * @throws \OCP\DB\Exception
	 */
	public function existing(array $fileIds): array;

	/**
	 * The ids of `$fileIds` that still have a file cache row outside a user's trash bin.
	 * @param list<int> $fileIds
	 * @return list<int>
	 * @throws \OCP\DB\Exception
	 */
	public function outsideTrashBin(array $fileIds): array;

	/**
	 * The ids of `$fileIds` whose file cache row is no photo, in the sense of `PhotoFiles::isPhoto`.
	 * @param list<int> $fileIds
	 * @return list<int>
	 * @throws \OCP\DB\Exception
	 */
	public function nonPhotos(array $fileIds): array;

	/**
	 * Whether the file cache holds anything directly in the folder, hidden files and what the user may not see included.
	 * @throws \OCP\DB\Exception
	 */
	public function holdsAny(int $folderId): bool;
}
