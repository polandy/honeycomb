<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

use OCA\Honeycomb\Service\Support\LockWait;
use OCP\DB\Exception as DbException;
use OCP\Files\AlreadyExistsException;
use OCP\Files\Folder;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Lets one request at a time use a name in a folder, since core's move, copy and new file overwrite what is there (ADR 0018). */
final class NameLock {
	/** How long a request waits for the name, and for a file another request holds. */
	private const int WAIT_SECONDS = 10;
	private const string KEY_PREFIX = 'honeycomb/name/';
	/** Core's lock key holds 64 characters. */
	private const int HASH_DIGITS = 40;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ILockingProvider $locks,
		private LockWait $lockWait,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Runs `$place`, which gives a file the name, while no other request uses the name, and looks right before each try that it is free.
	 * @template T
	 * @param callable(): T $place
	 * @return T
	 * @throws AlreadyExistsException when the name is taken; `$place` did not run
	 * @throws LockedException when another request held the name or the file for the whole wait
	 */
	public function place(Folder $folder, string $name, callable $place): mixed {
		$this->hold($folder, $name);
		try {
			return $this->lockWait->run(self::WAIT_SECONDS, static fn (): mixed => $folder->nodeExists($name) ? throw new AlreadyExistsException($name) : $place());
		} finally {
			$this->release($folder, $name);
		}
	}

	/**
	 * Takes the name from every other request until `release()` or the end of this request.
	 * @throws LockedException when another request held it for the whole wait
	 */
	public function hold(Folder $folder, string $name): void {
		$key = self::key($folder, $name);
		$this->lockWait->run(self::WAIT_SECONDS, fn () => $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE));
	}

	/** Whether a request holds the name. */
	public function isHeld(Folder $folder, string $name): bool {
		return $this->locks->isLocked(self::key($folder, $name), ILockingProvider::LOCK_EXCLUSIVE);
	}

	/** Frees the name; a lock that cannot be freed is logged and expires, so what was placed stands. */
	public function release(Folder $folder, string $name): void {
		try {
			$this->locks->releaseLock(self::key($folder, $name), ILockingProvider::LOCK_EXCLUSIVE);
		} catch (DbException|LockedException $e) {
			$this->logger->error('Could not free the lock of a file name', ['folderId' => $folder->getId(), 'exception' => $e]);
		}
	}

	/** By the folder's file id, which is the same for its owner and everyone it is shared with. */
	private static function key(Folder $folder, string $name): string {
		return self::KEY_PREFIX . substr(hash('sha256', $folder->getId() . '/' . mb_strtolower($name, 'UTF-8')), 0, self::HASH_DIGITS);
	}
}
