<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\HashKind;
use OCA\Honeycomb\Domain\Store\HashFailureStore;

/** Keeps hash failures in memory: the failed etag by file id and kind. */
final class FakeHashFailureStore implements HashFailureStore {
	use FakeRowsByFile;
	use FakeSharedCacheRows;

	/** @var array<int, array<string, string>> file id to kind to the etag that failed */
	public array $rows = [];

	#[\Override]
	public function find(HashKind $kind, array $fileIds): array {
		$etags = [];
		foreach ($fileIds as $fileId) {
			if (isset($this->rows[$fileId][$kind->value])) {
				$etags[$fileId] = $this->rows[$fileId][$kind->value];
			}
		}
		return $etags;
	}

	#[\Override]
	public function record(HashKind $kind, int $fileId, string $etag): void {
		$this->rows[$fileId][$kind->value] = $etag;
	}

	/**
	 * The rows moved to another file id stay as they are; the row holds no file id.
	 * @param array<string, string> $row
	 * @return array<string, string>
	 * @psalm-suppress UnusedParam
	 */
	private static function movedTo(array $row, int $fileId): array {
		return $row;
	}
}
