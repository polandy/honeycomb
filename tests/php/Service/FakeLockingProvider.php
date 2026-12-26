<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/** Core's locking as another request holds it for its first attempts, and as this request takes it; it refuses a key core's table cannot keep. */
final class FakeLockingProvider implements ILockingProvider {
	/** The length of the column `key` of core's `file_locks`. */
	public const int KEY_LENGTH = 64;
	/** @var array<string, int> the locks held, with their type */
	public array $held = [];
	/** @var list<string> every lock released, in order */
	public array $released = [];
	/** @var int how often a lock was asked for */
	public int $attempts = 0;

	public function __construct(
		private int $otherHoldsFor = 0,
	) {
	}

	#[\Override]
	public function isLocked(string $path, int $type): bool {
		return ($this->held[$path] ?? null) === $type || $this->attempts <= $this->otherHoldsFor;
	}

	#[\Override]
	public function acquireLock(string $path, int $type, ?string $readablePath = null): void {
		if (strlen($path) > self::KEY_LENGTH) {
			throw new \LengthException('Lock key over ' . self::KEY_LENGTH . " characters: $path");
		}
		$this->attempts++;
		if (isset($this->held[$path]) || $this->isLocked($path, $type)) {
			throw new LockedException($path);
		}
		$this->held[$path] = $type;
	}

	#[\Override]
	public function releaseLock(string $path, int $type): void {
		unset($this->held[$path]);
		$this->released[] = $path;
	}

	#[\Override]
	public function changeLock(string $path, int $targetType): void {
		throw new \LogicException('The preview lock never changes a lock');
	}

	#[\Override]
	public function releaseAll(): void {
		$this->held = [];
	}
}
