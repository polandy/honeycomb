<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** When the sweep first found each connection gone from the file for its user (IMMICH-003.32, ADR 0085). */
interface ImmichRetiredStore extends UserRowStore {
	/** Records the time unless the connection of the user is recorded already. */
	public function retire(string $userId, string $connectionId, int $at): void;

	/** @return list<RetiredConnection> */
	public function all(): array;

	/** Removes the record of the user's connection. */
	public function remove(string $userId, string $connectionId): void;
}
