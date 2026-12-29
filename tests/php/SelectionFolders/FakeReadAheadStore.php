<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\ReadAheadStore;

/** The rows read ahead in memory, with every save recorded. */
final class FakeReadAheadStore implements ReadAheadStore {
	/** @var array<string, array<int, FileRow>> */
	public array $rows = [];
	/** @var list<list<int>> the file ids of each save */
	public array $saves = [];

	/** The user whose rows cannot be read. */
	public ?string $failingFor = null;

	/** @return array<int, FileRow> every row of the user by file id */
	public function all(string $userId): array {
		if ($userId === $this->failingFor) {
			throw new \RuntimeException('The database is gone');
		}
		return $this->rows[$userId] ?? [];
	}

	#[\Override]
	public function fileIds(string $userId, int $after, int $limit): array {
		$ids = array_filter(array_keys($this->all($userId)), static fn (int $id): bool => $id > $after);
		sort($ids);
		return array_slice($ids, 0, $limit);
	}

	#[\Override]
	public function find(string $userId, array $fileIds): array {
		return array_intersect_key($this->all($userId), array_flip($fileIds));
	}

	#[\Override]
	public function save(string $userId, array $rows): void {
		$this->saves[] = array_map(static fn (FileRow $row): int => $row->fileId, $rows);
		foreach ($rows as $row) {
			$this->rows[$userId][$row->fileId] = $row;
		}
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->rows[$userId]);
	}

	#[\Override]
	public function drop(string $userId, array $fileIds): void {
		$this->rows[$userId] = array_diff_key($this->all($userId), array_flip($fileIds));
	}
}
