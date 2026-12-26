<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Finds files by their size or their current stored hash, without reading the names of a whole library (DUPLICATES-009, ADR 0123). */
interface LibraryHashes {
	/**
	 * The visual hashes of `$method` that are of their file's current etag, of the files directly in the folders `$folderIds`, hidden files and leads not told apart.
	 * @param list<int> $folderIds
	 * @return iterable<array{fileId: int, parent: int, hash: string}>
	 * @throws \OCP\DB\Exception
	 */
	public function visual(array $folderIds, int $method): iterable;

	/**
	 * The parent folder id of every entry of `$size` bytes, of any user, by file id; a folder whose content adds up to it is one too.
	 * @return array<int, int>
	 * @throws \OCP\DB\Exception
	 */
	public function ofSize(int $size): array;

	/**
	 * The folder id of every file, of any user, whose current content hash is one of `$sha256s`, by file id.
	 * @param list<string> $sha256s
	 * @return array<int, int>
	 * @throws \OCP\DB\Exception
	 */
	public function ofContent(array $sha256s): array;
}
