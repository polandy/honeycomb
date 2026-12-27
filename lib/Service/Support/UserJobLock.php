<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Runs one read or write of a user's server job while no other one runs, through core's locking provider (ADR 0099). */
final class UserJobLock {
	/** How long a short read and write of the job waits for another one, or for a busy database. */
	private const int WAIT_SECONDS = 10;

	public function __construct(
		private ILockingProvider $locks,
		private LockWait $lockWait,
		private OpenTransactions $transactions,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Runs `$action` under the exclusive lock `$key`.
	 * @template T
	 * @param callable(): T $action
	 * @return T
	 * @throws LockedException another request held the lock, or the database stayed busy, for the whole wait
	 */
	public function run(string $key, callable $action): mixed {
		$this->lockWait->lock(self::WAIT_SECONDS, $key, fn () => $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE));
		$callerTransaction = $this->transactions->any();
		try {
			return $action();
		} finally {
			if (!$callerTransaction) {
				$this->endTransactions();
			}
			$this->release($key);
		}
	}

	/** Rolls back what the action left open: on SQLite a failed one refuses every later write, so the lock could not be freed in it. */
	private function endTransactions(): void {
		while ($this->transactions->any()) {
			$this->transactions->rollBack();
		}
	}

	/** Frees the lock, waiting out a busy database; one it cannot free expires with its time to live, so the action's result stands. */
	private function release(string $key): void {
		try {
			$this->lockWait->lock(self::WAIT_SECONDS, $key, fn () => $this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE));
		} catch (LockedException $e) {
			$this->logger->error('Could not free the job lock of a user', ['key' => $key, 'exception' => $e]);
		}
	}
}
