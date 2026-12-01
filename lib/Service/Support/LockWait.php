<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\Lock\LockedException;

/** Waits out a lock another request holds in core's file locking, which never waits itself (ADR 0050, MOVE-002.14). */
final class LockWait {
	/** The pause between two tries at a held lock. */
	private const int RETRY_MILLISECONDS = 50;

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
}
