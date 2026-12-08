<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\DB\Exception;

/**
 * A database error with a reason, as the server wraps a driver's "database is locked".
 * @psalm-immutable
 */
final class BusyDatabaseError extends Exception {
	/** @param Exception::REASON_* $reason */
	public function __construct(
		private readonly int $reason,
	) {
		parent::__construct('SQLSTATE[HY000]: General error: 5 database is locked');
	}

	#[\Override]
	public function getReason(): ?int {
		return $this->reason;
	}
}
