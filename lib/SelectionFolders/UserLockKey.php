<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The key of a lock per user; the hashed user id keeps it within the 64 characters of core's `file_locks`. */
final class UserLockKey {
	private const int HASH_LENGTH = 32;

	/** @param string $prefix at most 32 characters */
	public static function of(string $prefix, string $userId): string {
		return $prefix . substr(hash('sha256', $userId), 0, self::HASH_LENGTH);
	}
}
