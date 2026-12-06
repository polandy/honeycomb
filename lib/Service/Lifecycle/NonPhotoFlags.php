<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Lifecycle;

use OCA\Honeycomb\Domain\Store\ExistingFiles;
use OCA\Honeycomb\Domain\Store\FlagStore;

/** Removes the flag rows of files that are no photo, which a flag never belongs to (DECISIONS-001.47). */
final class NonPhotoFlags {
	/** Rows per chunk; also Oracle's limit of an `IN` list. */
	private const int CHUNK = 1_000;

	public function __construct(
		private FlagStore $store,
		private ExistingFiles $files,
	) {
	}

	/**
	 * Walks the whole flags table once and returns how many rows it removed, or with `$dryRun` would remove.
	 * @throws \OCP\DB\Exception
	 */
	public function remove(bool $dryRun): int {
		$count = 0;
		$afterId = 0;
		do {
			$rows = $this->store->fileIdsAfter($afterId, self::CHUNK);
			if ($rows === []) {
				break;
			}
			$nonPhotos = array_flip($this->files->nonPhotos(array_values($rows)));
			$rowIds = array_keys(array_filter($rows, static fn (int $fileId): bool => isset($nonPhotos[$fileId])));
			$count += $rowIds === [] || $dryRun ? count($rowIds) : $this->store->deleteRows($rowIds);
			$afterId = array_key_last($rows);
		} while (count($rows) === self::CHUNK);
		return $count;
	}
}
