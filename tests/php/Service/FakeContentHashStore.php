<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\Store\ContentHashStore;

/** Keeps content hashes in memory, by file id. */
final class FakeContentHashStore implements ContentHashStore {
	use FakeRowsByFile;
	use FakeSharedCacheRows;

	/** @var array<int, ContentHash> */
	public array $rows = [];
	/** @var list<list<int>> The file ids of each `find()` call. */
	public array $findCalls = [];

	#[\Override]
	public function find(array $fileIds): array {
		$this->findCalls[] = $fileIds;
		return array_intersect_key($this->rows, array_flip($fileIds));
	}

	#[\Override]
	public function replace(array $hashes): void {
		foreach ($hashes as $row) {
			$this->rows[$row->fileId] = $row;
		}
	}

	/** The row moved to `$fileId`. */
	private static function movedTo(ContentHash $row, int $fileId): ContentHash {
		return new ContentHash($fileId, $row->etag, $row->size, $row->sha256);
	}
}
