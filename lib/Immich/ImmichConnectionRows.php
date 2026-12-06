<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** The connections that hold rows, and moving a user's rows to another connection (IMMICH-003.32, .33). */
interface ImmichConnectionRows {
	/**
	 * Each connection and user with a decision row, a facet row or a position, once.
	 * @return list<array{string, string}> (connection id, user id)
	 */
	public function connections(): array;

	/** The user's decision rows under the connection. */
	public function decisionCount(string $userId, string $connectionId): int;

	/** What adopt() would move, without moving anything. */
	public function plan(string $userId, string $from, string $to): Adoption;

	/** Re-keys the user's rows and position to the new connection, skipping assets it has a row of already. */
	public function adopt(string $userId, string $from, string $to): Adoption;
}
