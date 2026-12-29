<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\LibraryFolder;
use OCP\Files\Folder;

/** The folders of a library root, their photo files and the decisions on them, read from the file cache (FOLDERS-005). */
interface LibraryFiles {
	/**
	 * The root and every folder below it on its own storage, hidden ones and those a Team folder's advanced permissions deny the user left out, in path order.
	 * @return list<LibraryFolder>
	 */
	public function folders(Folder $root): array;

	/**
	 * The photo and video files, hidden ones left out, directly in the folders `$folderIds`.
	 * @param list<int> $folderIds
	 * @return list<array{fileId: int, parent: int, name: string, size: int, mtime: int}>
	 */
	public function photoFiles(array $folderIds): array;

	/**
	 * The photo files of `photoFiles()` without the videos, with the size and etag the hashing compares (ADR 0097).
	 * @param list<int> $folderIds
	 * @return list<array{fileId: int, parent: int, name: string, size: int, etag: string}>
	 */
	public function hashFiles(array $folderIds): array;

	/**
	 * The id of every photo file, no videos, below the root on its own storage, also of hidden ones and those the user may not see, which a scan leaves out.
	 * @return list<int>
	 */
	public function everyPhotoBelow(Folder $root): array;

	/**
	 * The XMP sidecars, hidden ones left out, directly in the folders `$folderIds`, with their size and etag (DUPLICATES-002).
	 * @param list<int> $folderIds
	 * @return list<array{fileId: int, parent: int, name: string, size: int, etag: string}>
	 */
	public function sidecarFiles(array $folderIds): array;

	/**
	 * How many files `hashFiles()` and `sidecarFiles()` list in each folder that holds one.
	 * @param list<int> $folderIds
	 * @return array<int, int> by folder id
	 */
	public function fileCounts(array $folderIds): array;

	/**
	 * The files directly in `$folderIds` that carry a flag or belong to a done series of `$userId`.
	 * @param list<int> $folderIds
	 * @return list<array{parent: int, name: string, flag: ?string, updatedAt: ?int, doneSeries: bool}>
	 */
	public function decisionRows(string $userId, array $folderIds): array;

	/**
	 * The folders among `$folderIds` that directly hold a file flagged rejected.
	 * @param list<int> $folderIds
	 * @return list<int>
	 */
	public function rejectedFolders(array $folderIds): array;
}
