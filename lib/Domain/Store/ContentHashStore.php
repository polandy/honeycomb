<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\ContentHash;

/** Where the content hashes are kept, one per file id with the etag they were taken from, for every user (ADR 0097). */
interface ContentHashStore extends FileRowStore, SharedCacheRows {
	/**
	 * The stored hashes among `$fileIds`, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, ContentHash>
	 * @throws \OCP\DB\Exception
	 */
	public function find(array $fileIds): array;

	/**
	 * Stores `$hashes` in place of the stored hashes of their files, all or nothing.
	 * @param list<ContentHash> $hashes each of another file
	 * @throws \OCP\DB\Exception
	 */
	public function replace(array $hashes): void;
}
