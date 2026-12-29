<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\AppFramework\Utility\ITimeFactory;

/** One turn of the reading ahead: reads files until its time is spent or the user works, saving every batch (ADR 0131). */
final class ReadAheadTurn {
	private int $taken = 0;

	public function __construct(
		private readonly ReadAheadStore $store,
		private readonly UserWork $work,
		private readonly ITimeFactory $time,
		private readonly string $userId,
		private readonly int $until,
	) {
	}

	/**
	 * Reads the files in their order, taking a batch at a time from `$rows`; answers whether none is left.
	 * @param iterable<FileRow> $rows
	 * @param int $left how many files `$rows` gives
	 * @param \Closure(FileRow): FileRow $read
	 * @param \Closure(int): mixed $report told how many files are left after each save
	 */
	public function read(iterable $rows, int $left, \Closure $read, \Closure $report): bool {
		$batch = [];
		foreach ($rows as $row) {
			$batch[] = $row;
			if (count($batch) === ReadAhead::BATCH) {
				if (!$this->batch($batch, $left, $read, $report)) {
					return false;
				}
				$left -= count($batch);
				$batch = [];
			}
		}
		return $batch === [] || $this->batch($batch, $left, $read, $report);
	}

	/**
	 * Reads and saves the batch; answers whether all of it was read.
	 * @param non-empty-list<FileRow> $batch
	 * @param \Closure(FileRow): FileRow $read
	 * @param \Closure(int): mixed $report
	 */
	private function batch(array $batch, int $left, \Closure $read, \Closure $report): bool {
		if ($this->taken > 0 && $this->work->isWorking($this->userId)) {
			$report(max(0, $left));
			return false;
		}
		$found = [];
		foreach ($batch as $row) {
			if ($this->isSpent()) {
				break;
			}
			$found[] = $read($row);
			$this->taken++;
		}
		$this->store->save($this->userId, $found);
		// Files that arrived since they were counted must not take the number below none.
		$report(max(0, $left - count($found)));
		return count($found) === count($batch);
	}

	/** Every turn reads one file at least, so many users or a slow listing never stop it for good. */
	private function isSpent(): bool {
		return $this->taken > 0 && $this->time->getTime() >= $this->until;
	}
}
