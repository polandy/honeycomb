<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/** An exclusive lock in core's file locking that a killed request blocks for minutes, where core itself keeps it for an hour (DUPLICATES-009). */
final class SlottedLock {
	/** A lock covers the time slot it is taken in and the next one, so a killed request's lock is forgotten after one to two slots. */
	public const int SLOT_SECONDS = 300;
	private const string KEY_PREFIX = 'honeycomb/slot/';
	private const int HASH_DIGITS = 40;

	public function __construct(
		private ILockingProvider $locks,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Takes the lock `$name` at once and answers the keys to release it with.
	 * @return list<string>
	 * @throws LockedException when another request holds it
	 */
	public function acquire(string $name): array {
		$slot = $this->slot();
		$held = [];
		try {
			foreach ([$slot, $slot + 1] as $covered) {
				$key = self::key($name, $covered);
				$this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE);
				$held[] = $key;
			}
		} catch (LockedException $e) {
			$this->release($held);
			throw $e;
		}
		return $held;
	}

	/** @param list<string> $keys what `acquire()` answered */
	public function release(array $keys): void {
		foreach ($keys as $key) {
			$this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE);
		}
	}

	/** Whether a request holds the lock `$name` now. */
	public function isHeld(string $name): bool {
		return $this->locks->isLocked(self::key($name, $this->slot()), ILockingProvider::LOCK_EXCLUSIVE);
	}

	private function slot(): int {
		return intdiv($this->time->getTime(), self::SLOT_SECONDS);
	}

	/** Hashed, as core's lock key holds 64 characters and a user id alone may take them all. */
	private static function key(string $name, int $slot): string {
		return self::KEY_PREFIX . substr(hash('sha256', "$name/$slot"), 0, self::HASH_DIGITS);
	}
}
