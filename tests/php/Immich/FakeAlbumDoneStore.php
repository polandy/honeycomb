<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\AlbumDone;
use OCA\Honeycomb\Immich\AlbumDoneStore;

/** The album done statuses in memory, by user, connection and album. */
final class FakeAlbumDoneStore implements AlbumDoneStore {
	/** @var array<string, AlbumDone> keyed `user/connection/album` */
	public array $rows = [];

	#[\Override]
	public function find(string $userId, string $connectionId, array $albumIds): array {
		$found = [];
		foreach ($albumIds as $albumId) {
			if (isset($this->rows["$userId/$connectionId/$albumId"])) {
				$found[$albumId] = $this->rows["$userId/$connectionId/$albumId"];
			}
		}
		return $found;
	}

	#[\Override]
	public function put(string $userId, string $connectionId, string $albumId, AlbumDone $done): void {
		$this->rows["$userId/$connectionId/$albumId"] = $done;
	}

	#[\Override]
	public function remove(string $userId, string $connectionId, string $albumId): void {
		unset($this->rows["$userId/$connectionId/$albumId"]);
	}

	#[\Override]
	public function doneAlbumIds(string $userId, string $connectionId): array {
		$ids = [];
		foreach (array_keys($this->rows) as $key) {
			[$user, $connection, $album] = explode('/', $key);
			if ($user === $userId && $connection === $connectionId) {
				$ids[] = $album;
			}
		}
		return $ids;
	}

	#[\Override]
	public function keepOnly(array $kept): int {
		$removed = 0;
		foreach (array_keys($this->rows) as $key) {
			[$user, $connection] = explode('/', $key);
			if (!in_array([$connection, $user], $kept, true)) {
				unset($this->rows[$key]);
				$removed++;
			}
		}
		return $removed;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		foreach (array_keys($this->rows) as $key) {
			if (str_starts_with($key, "$userId/")) {
				unset($this->rows[$key]);
			}
		}
	}
}
