<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;

/** Keeps the done statuses in memory, by the folder's file id. */
final class FakeFolderDoneStore implements FolderDoneStore {
	use FakeRowsByFile;

	/** @var array<int, FolderDone> */
	public array $rows = [];

	#[\Override]
	public function find(array $fileIds): array {
		return array_intersect_key($this->rows, array_flip($fileIds));
	}

	#[\Override]
	public function put(FolderDone ...$done): void {
		foreach ($done as $row) {
			$this->rows[$row->fileId] = $row;
		}
	}

	#[\Override]
	public function remove(int ...$fileIds): void {
		foreach ($fileIds as $fileId) {
			unset($this->rows[$fileId]);
		}
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->rows = array_map(static fn (FolderDone $row): FolderDone => $row->userId === $userId ? new FolderDone($row->fileId, null, $row->doneAt, $row->photos) : $row, $this->rows);
	}

	/** The row moved to `$fileId`. */
	private static function movedTo(FolderDone $row, int $fileId): FolderDone {
		return new FolderDone($fileId, $row->userId, $row->doneAt, $row->photos);
	}

	/**
	 * Read through a method, so psalm does not keep what a test last assigned.
	 *
	 * @return array<int, FolderDone>
	 */
	public function rows(): array {
		return $this->rows;
	}
}
