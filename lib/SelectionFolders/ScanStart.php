<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\IUser;
use OCP\Lock\ILockingProvider;

/**
 * Starts a scan under a lock, so the reading ahead gives way while the library is still listed (SELFOLDERS-002.31).
 * @psalm-import-type Status from ScanReport
 */
final readonly class ScanStart {
	private const string LOCK_PREFIX = 'honeycomb/selection-scan-start/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanService $scans,
		private ILockingProvider $locks,
	) {
	}

	/**
	 * Starts the scan as `ScanService::start()` does. The lock is shared, so two starts never refuse each other.
	 * @return Status
	 */
	public function start(IUser $user, mixed $folders): array {
		$lock = self::lockKey($user->getUID());
		$this->locks->acquireLock($lock, ILockingProvider::LOCK_SHARED);
		try {
			return $this->scans->start($user, $folders);
		} finally {
			$this->locks->releaseLock($lock, ILockingProvider::LOCK_SHARED);
		}
	}

	/** The lock a start of the user's scan holds. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}
}
