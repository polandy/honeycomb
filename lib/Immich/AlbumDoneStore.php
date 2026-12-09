<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** The user's Done status per Immich album, one row per user, connection and album (IMMICH-005.12, .13, .16). */
interface AlbumDoneStore extends UserRowStore {
	/**
	 * The statuses of the albums that have one.
	 * @param list<string> $albumIds
	 * @return array<string, AlbumDone> by album id
	 */
	public function find(string $userId, string $connectionId, array $albumIds): array;

	/** Stores the status, replacing the album's earlier one. */
	public function put(string $userId, string $connectionId, string $albumId, AlbumDone $done): void;

	/** Removes the status; none is not an error. */
	public function remove(string $userId, string $connectionId, string $albumId): void;

	/** @return list<string> */
	public function doneAlbumIds(string $userId, string $connectionId): array;

	/**
	 * Removes the statuses of every pair of connection and user not in `$kept`.
	 * @param list<array{string, string}> $kept each [connectionId, userId]
	 * @return int the rows removed
	 */
	public function keepOnly(array $kept): int;
}
