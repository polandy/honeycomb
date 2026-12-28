<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/** A locking provider that keeps its locks in memory, with some taken by "another request" up front. */
final class FakeLocks implements ILockingProvider {
	/** The length of `oc_file_locks.key`, where core keeps a key without a memcache. */
	public const int KEY_LENGTH = 64;

	/** @var array<string, true> the paths locked */
	public array $held = [];

	/** @var list<string> the paths ever acquired, released ones too */
	public array $acquired = [];

	/** @param list<string> $held paths another request holds */
	public function __construct(array $held = []) {
		$this->held = array_fill_keys($held, true);
	}

	#[\Override]
	public function isLocked(string $path, int $type): bool {
		return isset($this->held[$path]);
	}

	#[\Override]
	public function acquireLock(string $path, int $type, ?string $readablePath = null): void {
		if (strlen($path) > self::KEY_LENGTH) {
			throw new \LengthException("The lock key is too long for the database: $path");
		}
		if (isset($this->held[$path])) {
			throw new LockedException($path);
		}
		$this->held[$path] = true;
		$this->acquired[] = $path;
	}

	#[\Override]
	public function releaseLock(string $path, int $type): void {
		unset($this->held[$path]);
	}

	#[\Override]
	public function changeLock(string $path, int $targetType): void {
	}

	#[\Override]
	public function releaseAll(): void {
		$this->held = [];
	}
}
