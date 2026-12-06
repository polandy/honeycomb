<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Service\Support\Pause;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/** Keeps files of one name out of one trash bin second, since Nextcloud overwrites the earlier copy (ADR 0037). */
final class TrashNameSpacing {
	private const CACHE_PREFIX = 'honeycomb-trash-ended';
	private const ENDED_SECONDS = 5;
	private const NEVER = -1;

	/** @var array<string, int> the last second each name may have been trashed in, this request */
	private array $lastSecond = [];

	/** The second a delete of each user's name last ended in, shared by the requests; Nextcloud frees a request's locks when it ends. */
	private ICache $ended;

	public function __construct(
		private ITimeFactory $time,
		private Pause $pause,
		private ILockingProvider $locks,
		ICacheFactory $caches,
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

	/** Takes the name from every other request while this delete runs, unless a request ended its delete in the current second. */
	private function enter(string $user, string $name): bool {
		try {
			$this->locks->acquireLock(self::busyKey($user, $name), ILockingProvider::LOCK_EXCLUSIVE);
		} catch (LockedException) {
			return false;
		}
		if ((int)($this->ended->get(self::endKey($user, $name)) ?? self::NEVER) >= $this->time->getTime()) {
			$this->locks->releaseLock(self::busyKey($user, $name), ILockingProvider::LOCK_EXCLUSIVE);
			return false;
		}
		return true;
	}

	/** Keeps the second the delete ended in, which Nextcloud may have stamped, for the requests that follow, then lets them in. */
	private function leave(string $user, string $name): void {
		try {
			$this->ended->set(self::endKey($user, $name), $this->time->getTime(), self::ENDED_SECONDS);
		} finally {
			$this->locks->releaseLock(self::busyKey($user, $name), ILockingProvider::LOCK_EXCLUSIVE);
		}
	}

	private static function busyKey(string $user, string $name): string {
		return sprintf('honeycomb/trash/%s/%s', $user, $name);
	}

	private static function endKey(string $user, string $name): string {
		return sprintf('%s/%s', $user, $name);
	}
}
