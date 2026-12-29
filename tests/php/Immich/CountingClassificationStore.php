<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ListingFilters;

/** Counts the assets recorded and keeps none, so a test of the memory measures the pass alone. */
final class CountingClassificationStore implements ClassificationStore {
	public int $assets = 0;
	private string $last = '';
	public int $largestBlock = 0;

	#[\Override]
	public function record(string $userId, string $connectionId, array $assets, int $pass): void {
		foreach ($assets as $asset) {
			// A page starts at the last asset of the one before; the ids ascend with the capture times.
			$this->assets += $asset->assetId > $this->last ? 1 : 0;
			$this->last = max($this->last, $asset->assetId);
		}
		$this->largestBlock = max($this->largestBlock, count($assets));
	}

	#[\Override]
	public function forgetUnseen(string $userId, string $connectionId, int $pass): void {
	}

	#[\Override]
	public function forgetUser(string $userId): void {
	}

	#[\Override]
	public function count(string $userId, string $connectionId): int {
		return $this->assets;
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $assetIds): array {
		return [];
	}

	#[\Override]
	public function page(string $userId, string $connectionId, ListingFilters $filters, ?array $after, int $limit): array {
		return [];
	}

	#[\Override]
	public function counts(string $userId, string $connectionId, ListingFilters $filters): array {
		return [];
	}

	#[\Override]
	public function holds(string $connectionId): bool {
		return $this->assets > 0;
	}
}
