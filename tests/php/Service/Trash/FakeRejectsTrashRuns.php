<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\Store\RejectsTrashRuns;

/** Keeps the runs as JSON text in memory, so each load reads what the last save wrote; a save can be made to fail, as a process killed mid-run would. */
final class FakeRejectsTrashRuns implements RejectsTrashRuns {
	/** @var array<string, string> user id → stored JSON */
	public array $stored = [];
	/** How many saves still succeed before every further one fails, as a process killed mid-run; null never fails. */
	public ?int $savesLeft = null;

	#[\Override]
	public function load(string $userId): ?array {
		return isset($this->stored[$userId]) ? (array)json_decode($this->stored[$userId], true, flags: JSON_THROW_ON_ERROR) : null;
	}

	#[\Override]
	public function save(string $userId, array $job): void {
		if ($this->savesLeft !== null && $this->savesLeft-- <= 0) {
			throw new \RuntimeException('The process died before the save');
		}
		$this->stored[$userId] = json_encode($job, JSON_THROW_ON_ERROR);
	}

	#[\Override]
	public function delete(string $userId): void {
		unset($this->stored[$userId]);
	}

	#[\Override]
	public function users(): array {
		return array_map(strval(...), array_keys($this->stored));
	}

	/**
	 * Read through a method, so psalm does not keep what a test last assigned.
	 *
	 * @return array<string, string>
	 */
	public function stored(): array {
		return $this->stored;
	}
}
