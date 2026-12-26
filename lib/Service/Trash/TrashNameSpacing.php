<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Keeps files of one name out of one trash bin second, since Nextcloud overwrites the earlier copy, and runs one user's deletes one at a time (ADR 0037). */
final class TrashNameSpacing {
	private const CACHE_PREFIX = 'honeycomb-trash-ended';
	private const ENDED_SECONDS = 5;
	private const NEVER = -1;
	private const string LOCK_PREFIX = 'honeycomb/trash/';
	/** How long a delete waits for another request's delete of the user, or for a busy database. */
	private const int LOCK_WAIT_SECONDS = 10;
	/** The database errors that mean another connection holds the rows, so the lock counts as held. */
	private const array BUSY_REASONS = [Exception::REASON_LOCK_WAIT_TIMEOUT, Exception::REASON_DEADLOCK];

	/** @var array<string, int> the last second each name may have been trashed in, this request */
	private array $lastSecond = [];

	/** The second a delete of each user's name last ended in, shared by the requests; Nextcloud frees a request's locks when it ends. */
	private ICache $ended;

	/** Whether the user's lock stayed held for a whole wait, after which this request tries each file once. */
	private bool $starved = false;

	public function __construct(
		private ITimeFactory $time,
		private Pause $pause,
		private ILockingProvider $locks,
		ICacheFactory $caches,
		private LockWait $lockWait,
		private LoggerInterface $logger,
	) {
		$this->ended = $caches->createDistributed(self::CACHE_PREFIX);
	}

	/**
	 * True when no file of these names may have been trashed in the current second.
	 * @param list<string> $names
	 */
	public function clear(array $names): bool {
		$now = $this->time->getTime();
		foreach ($names as $name) {
			if (($this->lastSecond[$name] ?? PHP_INT_MIN) >= $now) {
				return false;
			}
		}
		return true;
	}

	/** Pauses until the clock is past the current second. */
	public function awaitNextSecond(): void {
		$this->pause->until($this->time->getTime() + 1);
	}

	/**
	 * Runs `$trash` for `$user`'s file named `$name` once the name is clear in this request and in every other, and keeps the name until the second after it.
	 * @template T
	 * @param callable(): T $trash
	 * @return T
	 * @throws LockedException another request deleted for the user, or the database stayed busy, for the whole wait
	 */
	public function trash(string $user, string $name, callable $trash): mixed {
		while (!$this->clear([$name]) || !$this->enter($user, $name)) {
			$this->awaitNextSecond();
		}
		try {
			return $trash();
		} finally {
			$this->lastSecond[$name] = $this->time->getTime();
			$this->leave($user, $name);
		}
	}

	/** Takes the user from every other request while this delete runs, unless a request ended a delete of the name in the current second. */
	private function enter(string $user, string $name): bool {
		$key = self::lockKey($user);
		try {
			$this->lockWait->run($this->starved ? 0 : self::LOCK_WAIT_SECONDS, fn () => $this->busyAsLocked($key, fn () => $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE)));
		} catch (LockedException $e) {
			$this->starved = true;
			throw $e;
		}
		if ((int)($this->ended->get(self::endKey($user, $name)) ?? self::NEVER) >= $this->time->getTime()) {
			$this->release($user);
			return false;
		}
		return true;
	}

	/** Keeps the second the delete ended in, which Nextcloud may have stamped, for the requests that follow, then lets them in. */
	private function leave(string $user, string $name): void {
		try {
			$this->ended->set(self::endKey($user, $name), $this->time->getTime(), self::ENDED_SECONDS);
		} finally {
			$this->release($user);
		}
	}

	/** Frees the user, waiting out a busy database; a lock it cannot free expires with its time to live, so the delete stands. */
	private function release(string $user): void {
		$key = self::lockKey($user);
		try {
			$this->lockWait->run(self::LOCK_WAIT_SECONDS, fn () => $this->busyAsLocked($key, fn () => $this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE)));
		} catch (LockedException $e) {
			$this->logger->error('Could not free the trash lock of a user', ['user' => $user, 'exception' => $e]);
		}
	}

	/**
	 * Runs `$lockAction`, turning a database another connection holds into a held lock on `$key`.
	 * @throws LockedException
	 */
	private function busyAsLocked(string $key, callable $lockAction): void {
		try {
			$lockAction();
		} catch (Exception $e) {
			if (!in_array($e->getReason(), self::BUSY_REASONS, true)) {
				throw $e;
			}
			throw new LockedException($key, $e);
		}
	}

	/** The lock a delete of the user holds while it runs. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}

	private static function endKey(string $user, string $name): string {
		return sprintf('%s/%s', $user, $name);
	}
}
