<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\CopyRecord;

/** The verified copies of Immich assets, one row per user, connection and asset (IMMICH-009.1, ADR 0103). */
interface CopyRecordStore extends UserRowStore {
	/**
	 * Stores the records, each replacing the asset's earlier one.
	 * @param list<CopyRecord> $records
	 * @throws \OCP\DB\Exception
	 */
	public function put(string $userId, string $connectionId, array $records, int $at): void;

	/**
	 * The records of the asked assets that have one.
	 * @param list<string> $assetIds
	 * @return array<string, CopyRecord> by asset id
	 * @throws \OCP\DB\Exception
	 */
	public function find(string $userId, string $connectionId, array $assetIds): array;

	/**
	 * Every record of the pictures, in asset id order.
	 * @param list<string> $pictureIds
	 * @return list<CopyRecord>
	 * @throws \OCP\DB\Exception
	 */
	public function ofPictures(string $userId, string $connectionId, array $pictureIds): array;

	/**
	 * Marks the assets as gone to Immich's trash.
	 * @param list<string> $assetIds
	 * @throws \OCP\DB\Exception
	 */
	public function markRemoved(string $userId, string $connectionId, array $assetIds, int $at): void;

	/**
	 * Marks the assets as back from Immich's trash.
	 * @param list<string> $assetIds
	 * @throws \OCP\DB\Exception
	 */
	public function markRestored(string $userId, string $connectionId, array $assetIds): void;

	/**
	 * Removes the assets' records, so they count as not copied.
	 * @param list<string> $assetIds
	 * @throws \OCP\DB\Exception
	 */
	public function forget(string $userId, string $connectionId, array $assetIds): void;

	/**
	 * Removes the records of every pair of connection and user not in `$kept`.
	 * @param list<array{string, string}> $kept each [connectionId, userId]
	 * @return int the rows removed
	 */
	public function keepOnly(array $kept): int;
}
