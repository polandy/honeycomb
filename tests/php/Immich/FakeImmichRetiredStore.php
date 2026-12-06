<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ImmichRetiredStore;
use OCA\Honeycomb\Immich\RetiredConnection;

/** The retired connections in memory, by user and connection. */
final class FakeImmichRetiredStore implements ImmichRetiredStore {
	/** @var array<string, array<string, int>> the time each was first found gone, by user and connection */
	public array $rows = [];

	#[\Override]
	public function retire(string $userId, string $connectionId, int $at): void {
		$this->rows[$userId][$connectionId] ??= $at;
	}

	#[\Override]
	public function all(): array {
		$all = [];
		foreach ($this->rows as $userId => $connections) {
			foreach ($connections as $connectionId => $at) {
				$all[] = new RetiredConnection((string)$connectionId, (string)$userId, $at);
			}
		}
		return $all;
	}

	#[\Override]
	public function remove(string $userId, string $connectionId): void {
		unset($this->rows[$userId][$connectionId]);
		if (($this->rows[$userId] ?? null) === []) {
			unset($this->rows[$userId]);
		}
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->rows[$userId]);
	}
}
