<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\Lock\ILockingProvider;

/** Keeps the jobs as JSON text in memory, so each load reads what the last save wrote, as the app data does. */
final class FakeOrphanedTrashJobs implements OrphanedTrashJobs {
	/** @var array<string, string> user id → stored JSON */
	public array $stored = [];
	/** How many saves happened. */
	public int $saves = 0;
	/** When set, a load without the user's job lock reads a file half rewritten, as the app data answers it: `[]`. */
	public ?FakeLocks $tornWithout = null;

	#[\Override]
	public function load(string $userId): ?array {
		if ($this->tornWithout !== null && isset($this->stored[$userId]) && !$this->tornWithout->isLocked(OrphanedSidecarJob::lockKey($userId), ILockingProvider::LOCK_EXCLUSIVE)) {
			return [];
		}
		return isset($this->stored[$userId]) ? (array)json_decode($this->stored[$userId], true, flags: JSON_THROW_ON_ERROR) : null;
	}

	#[\Override]
	public function save(string $userId, array $job): void {
		$this->saves++;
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
