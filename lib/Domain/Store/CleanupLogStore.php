<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;

/** The duplicates cleanup log of each user: what each run moved to the trash bin (DUPLICATES-006, ADR 0122). */
interface CleanupLogStore extends UserRowStore {
	/**
	 * Stores the entries for the user.
	 * @param list<CleanupEntry> $entries
	 * @throws \OCP\DB\Exception
	 */
	public function record(string $userId, array $entries): void;

	/**
	 * The user's entries of one run, in the order stored.
	 * @return list<CleanupEntry>
	 * @throws \OCP\DB\Exception
	 */
	public function run(string $userId, string $runId): array;

	/**
	 * The user's entries recorded at or after `$since`, newest first.
	 * @return list<CleanupEntry>
	 * @throws \OCP\DB\Exception
	 */
	public function since(string $userId, int $since): array;

	/**
	 * Sets the state of the user's entries with the ids.
	 * @param list<int> $ids
	 * @throws \OCP\DB\Exception
	 */
	public function mark(string $userId, array $ids, CleanupState $state): void;

	/**
	 * Drops the user's entries recorded before `$before`.
	 * @throws \OCP\DB\Exception
	 */
	public function forgetBefore(string $userId, int $before): void;
}
