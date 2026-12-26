<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\Lock\ILockingProvider;

/** Runs one read or write of a user's server job while no other one runs, through core's locking provider (ADR 0099). */
final class UserJobLock {
	/** How long a short read and write of the job waits for another one. */
	private const int WAIT_SECONDS = 10;
	/** The length of `oc_file_locks.key`, where core keeps a key without a memcache. */
	private const int KEY_LENGTH = 64;

	public function __construct(
		private ILockingProvider $locks,
		private LockWait $lockWait,
	) {
	}

	/**
	 * Runs `$action` under the exclusive lock `$key`, by its hash when it is too long for the database.
	 * @template T
	 * @param callable(): T $action
	 * @return T
	 */
	public function run(string $key, callable $action): mixed {
		$key = strlen($key) <= self::KEY_LENGTH ? $key : hash('sha256', $key);
		$this->lockWait->run(self::WAIT_SECONDS, fn () => $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE));
		try {
			return $action();
		} finally {
			$this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE);
		}
	}
}
