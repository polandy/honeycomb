<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** The kinds the classification found, kept with the asset facets of honeycomb's own table; a decision is never touched (IMMICH-006). */
interface ClassificationStore extends UserRowStore {
	/**
	 * Stores the assets as seen by the pass, replacing the kind of those known, in one transaction; undecided ones of the connection's previous user become the user's.
	 * @param list<ClassifiedAsset> $assets
	 * @param int $pass the start of the pass, in seconds
	 */
	public function record(string $userId, string $connectionId, array $assets, int $pass): void;

	/** After a full pass: forgets the assets earlier passes saw and this one did not; a decided one keeps its row, marked hidden. */
	public function forgetUnseen(string $userId, string $connectionId, int $pass): void;

	/** How many visible assets the passes have seen. */
	public function count(string $userId, string $connectionId): int;

	/** Whether the passes have left any asset under the connection, whoever its user was. */
	public function holds(string $connectionId): bool;
}
