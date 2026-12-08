<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\DB\Exception;
use OCP\Lock\ILockingProvider;

/** In-memory locks whose database answers "database is locked" to the first tries, as SQLite does while another request writes. */
final class BusyDatabaseLocks implements ILockingProvider {
	public function __construct(
		public FakeLocks $locks = new FakeLocks(),
		private int $busyAcquires = 0,
		private int $busyReleases = 0,
		private int $reason = Exception::REASON_LOCK_WAIT_TIMEOUT,
	) {
	}

	/** A database error with `$reason`, as the server wraps a driver's. */
	public static function error(int $reason): Exception {
		return new class('SQLSTATE[HY000]: General error: 5 database is locked', $reason) extends Exception {
			public function __construct(
				string $message,
				private int $reason,
			) {
				parent::__construct($message);
			}

			#[\Override]
			public function getReason(): ?int {
				return $this->reason;
			}
		};
	}

	#[\Override]
	public function isLocked(string $path, int $type): bool {
		return $this->locks->isLocked($path, $type);
	}

	#[\Override]
	public function acquireLock(string $path, int $type, ?string $readablePath = null): void {
		if ($this->busyAcquires-- > 0) {
			throw self::error($this->reason);
		}
		$this->locks->acquireLock($path, $type, $readablePath);
	}

	#[\Override]
	public function releaseLock(string $path, int $type): void {
		if ($this->busyReleases-- > 0) {
			throw self::error($this->reason);
		}
		$this->locks->releaseLock($path, $type);
	}

	#[\Override]
	public function changeLock(string $path, int $targetType): void {
	}

	#[\Override]
	public function releaseAll(): void {
		$this->locks->releaseAll();
	}
}
