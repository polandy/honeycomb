<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\DB\Exception;
use OCP\Lock\LockedException;

/** Waits out a lock another request holds in core's file locking, which never waits itself (ADR 0050, MOVE-002.14). */
final class LockWait {
	/** The pause between two tries at a held lock. */
	private const int RETRY_MILLISECONDS = 50;
	/** The database errors that mean another connection holds the rows, so the lock counts as held. */
	private const array BUSY_REASONS = [Exception::REASON_LOCK_WAIT_TIMEOUT, Exception::REASON_DEADLOCK];

	public function __construct(
		private Pause $pause,
	) {
	}

	/**
	 * The result of `$action`, tried again every 50 ms while a lock refuses it, for at most `$seconds`.
	 * @template T
	 * @param callable(): T $action
	 * @return T
	 * @throws LockedException the last refusal, once the wait is over
	 */
	public function run(int $seconds, callable $action): mixed {
		$retries = intdiv($seconds * 1_000, self::RETRY_MILLISECONDS);
		for ($retry = 0; ; $retry++) {
			try {
				return $action();
			} catch (LockedException $e) {
				if ($retry >= $retries) {
					throw $e;
				}
				$this->pause->forMilliseconds(self::RETRY_MILLISECONDS);
			}
		}
	}

	/**
	 * Takes or frees the lock `$key` through `$lockAction` as `run()` does, a busy database counting as a held lock.
	 * @param callable(): void $lockAction
	 * @throws LockedException the last refusal, once the wait is over
	 */
	public function lock(int $seconds, string $key, callable $lockAction): void {
		$this->run($seconds, static function () use ($key, $lockAction): void {
			try {
				$lockAction();
			} catch (Exception $e) {
				if (!in_array($e->getReason(), self::BUSY_REASONS, true)) {
					throw $e;
				}
				throw new LockedException($key, $e);
			}
		});
	}
}
