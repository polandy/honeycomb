<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\AppFramework\Utility\ITimeFactory;

/** One turn of the reading ahead: reads files until its time is spent or the user works, saving every batch (ADR 0131). */
final class ReadAheadTurn {
	private int $taken = 0;

	/** @param array<int, FileRow> $rows every listed row by file id, updated with what is read */
	public function __construct(
		private readonly ReadAheadStore $store,
		private readonly UserWork $work,
		private readonly ITimeFactory $time,
		private readonly string $userId,
		private readonly int $until,
		private array $rows,
	) {
	}

	/** @return array<int, FileRow> */
	public function rows(): array {
		return $this->rows;
	}

	/**
	 * Reads the files in their order; answers whether none is left.
	 * @param list<int> $fileIds
	 * @param \Closure(FileRow): FileRow $read
	 * @param \Closure(int): mixed $report told how many files are left after each save
	 */
	public function read(array $fileIds, \Closure $read, \Closure $report): bool {
		foreach (array_chunk($fileIds, ReadAhead::BATCH) as $index => $batch) {
			$left = count($fileIds) - $index * ReadAhead::BATCH;
			if ($this->taken > 0 && $this->work->isWorking($this->userId)) {
				$report($left);
				return false;
			}
			$found = [];
			foreach ($batch as $fileId) {
				if ($this->isSpent()) {
					break;
				}
				$found[] = $this->rows[$fileId] = $read($this->rows[$fileId]);
				$this->taken++;
			}
			$this->store->save($this->userId, $found);
			$report($left - count($found));
			if (count($found) < count($batch)) {
				return false;
			}
		}
		return true;
	}

	/** Every turn reads one file at least, so many users or a slow listing never stop it for good. */
	private function isSpent(): bool {
		return $this->taken > 0 && $this->time->getTime() >= $this->until;
	}
}
