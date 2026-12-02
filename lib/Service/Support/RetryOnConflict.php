<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\DB\Exception as DbException;

/** Repeats a rolled-back save that lost a race on the unique key or a MySQL lock; the repeat replaces the winner's row. */
final class RetryOnConflict {
	/** A save tries this often; each repeat follows a concurrent save of the same file committing first. */
	private const int ATTEMPTS = 3;

	/** The database errors a concurrent save of the same file causes. */
	private const array REPEATED_REASONS = [
		DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION,
		DbException::REASON_DEADLOCK,
		DbException::REASON_LOCK_WAIT_TIMEOUT,
	];

	/**
	 * Runs `$save`, again after a unique key conflict, a deadlock or a lock wait timeout, and answers its result.
	 * @template T
	 * @param callable(): T $save
	 * @return T
	 * @throws DbException for any other database error, or one of these on every attempt
	 */
	public static function run(callable $save): mixed {
		for ($attempt = 1;; ++$attempt) {
			try {
				return $save();
			} catch (DbException $e) {
				if (!in_array($e->getReason(), self::REPEATED_REASONS, true) || $attempt >= self::ATTEMPTS) {
					throw $e;
				}
			}
		}
	}
}
