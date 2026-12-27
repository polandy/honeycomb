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
use OCP\Files\InvalidPathException;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\StorageNotAvailableException;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Keeps files of one name out of one trash bin second, since Nextcloud overwrites the earlier copy, also across the requests of everyone who deletes into that trash bin, and runs one user's deletes one at a time (ADR 0037). */
final class TrashNameSpacing {
	private const CACHE_PREFIX = 'honeycomb-trash-ended';
	/** The locks' key prefixes, one lock per user's trash bin and one per storage of Team folders. */
	private const string LOCK_PREFIX = 'honeycomb/trash/';
	private const string TEAM_LOCK_PREFIX = 'honeycomb/trash/team/';
	private const ENDED_SECONDS = 5;
	private const NEVER = -1;
	/** How long a delete waits for another request's delete into the same trash bin, or for a busy database. */
	private const int LOCK_WAIT_SECONDS = 10;
	/** The database errors that mean another connection holds the rows, so the lock counts as held. */
	private const array BUSY_REASONS = [Exception::REASON_LOCK_WAIT_TIMEOUT, Exception::REASON_DEADLOCK];

	/** @var array<string, int> the last second each name may have been trashed in, this request */
	private array $lastSecond = [];

	/** The second a delete of each trash bin's name last ended in, shared by the requests; Nextcloud frees a request's locks when it ends. */
	private ICache $ended;

	/** Whether a lock stayed held for a whole wait, after which this request tries each file once. */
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
	 * Runs `$trash`, `$user`'s delete of `$node`, once its name is clear in this request and in every other that reaches the same trash bin, and keeps the name until the second after it.
	 * @template T
	 * @param callable(): T $trash
	 * @return T
	 * @throws LockedException another request deleted into one of the trash bins, or the database stayed busy, for the whole wait
	 */
	public function trash(string $user, Node $node, callable $trash): mixed {
		$name = $node->getName();
		$bins = self::bins($user, $node);
		while (!$this->clear([$name]) || !$this->enter($bins, $name)) {
			$this->awaitNextSecond();
		}
		try {
			return $trash();
		} finally {
			$this->lastSecond[$name] = $this->time->getTime();
			$this->leave($bins, $name);
		}
	}

	/**
	 * The lock keys of the trash bins a delete of `$node` reaches, in one order for every request: the user's own, which also gets a copy of a shared file, and its owner's or the Team folders'.
	 * @return list<string>
	 * @psalm-suppress ArgumentTypeCoercion The storage class belongs to another app, which psalm does not load.
	 */
	private static function bins(string $user, Node $node): array {
		$bins = [self::lockKey($user)];
		try {
			$bins[] = $node->getStorage()->instanceOfStorage(TrashBinGuard::TEAM_FOLDER_STORAGE)
				? self::TEAM_LOCK_PREFIX . (int)$node->getMountPoint()->getNumericStorageId()
				: self::lockKey($node->getOwner()?->getUID() ?? $user);
		} catch (NotFoundException|InvalidPathException|StorageNotAvailableException) {
			// The delete meets the same failure and reports it.
			return $bins;
		}
		$bins = array_unique($bins);
		sort($bins);
		return $bins;
	}

	/**
	 * Takes the trash bins from every other request while this delete runs, unless a request ended a delete of the name in the current second.
	 * @param list<string> $bins
	 */
	private function enter(array $bins, string $name): bool {
		$held = [];
		$entered = false;
		try {
			foreach ($bins as $bin) {
				$this->acquire($bin);
				$held[] = $bin;
			}
			$now = $this->time->getTime();
			$entered = array_filter($bins, fn (string $bin): bool => (int)($this->ended->get(self::endKey($bin, $name)) ?? self::NEVER) >= $now) === [];
		} finally {
			if (!$entered) {
				$this->release($held);
			}
		}
		return $entered;
	}

	/** @throws LockedException */
	private function acquire(string $bin): void {
		try {
			$this->lockWait->run($this->starved ? 0 : self::LOCK_WAIT_SECONDS, fn () => $this->busyAsLocked($bin, fn () => $this->locks->acquireLock($bin, ILockingProvider::LOCK_EXCLUSIVE)));
		} catch (LockedException $e) {
			$this->starved = true;
			throw $e;
		}
	}

	/**
	 * Keeps the second the delete ended in, which Nextcloud may have stamped, for the requests that follow, then lets them in.
	 * @param list<string> $bins
	 */
	private function leave(array $bins, string $name): void {
		try {
			foreach ($bins as $bin) {
				$this->ended->set(self::endKey($bin, $name), $this->time->getTime(), self::ENDED_SECONDS);
			}
		} finally {
			$this->release($bins);
		}
	}

	/**
	 * Frees the trash bins, waiting out a busy database; a lock it cannot free expires with its time to live, so the delete stands.
	 * @param list<string> $bins
	 */
	private function release(array $bins): void {
		foreach ($bins as $bin) {
			try {
				$this->lockWait->run(self::LOCK_WAIT_SECONDS, fn () => $this->busyAsLocked($bin, fn () => $this->locks->releaseLock($bin, ILockingProvider::LOCK_EXCLUSIVE)));
			} catch (LockedException $e) {
				$this->logger->error('Could not free the lock of a trash bin', ['lock' => $bin, 'exception' => $e]);
			}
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

	/** The lock of a user's trash bin. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}

	private static function endKey(string $bin, string $name): string {
		return sprintf('%s/%s', $bin, $name);
	}
}
