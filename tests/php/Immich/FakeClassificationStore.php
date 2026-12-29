<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCP\DB\Exception as DbException;

/** The classified assets in memory, keyed by connection and asset like their unique index; it knows no decisions. */
final class FakeClassificationStore implements ClassificationStore {
	/** @var array<string, array{user: string, connection: string, asset: ClassifiedAsset, pass: int}> */
	public array $rows = [];
	/** How many `record()` calls still fail, as a decision winning the insert would. */
	public int $failures = 0;

	#[\Override]
	public function record(string $userId, string $connectionId, array $assets, int $pass): void {
		if ($this->failures > 0) {
			--$this->failures;
			throw new FakeDbException(DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION);
		}
		foreach ($assets as $asset) {
			$this->rows["$connectionId/{$asset->assetId}"] = ['user' => $userId, 'connection' => $connectionId, 'asset' => $asset, 'pass' => $pass];
		}
	}

	#[\Override]
	public function forgetUnseen(string $userId, string $connectionId, int $pass): void {
		$this->rows = array_filter($this->rows, static fn (array $row): bool => $row['user'] !== $userId || $row['connection'] !== $connectionId || $row['pass'] >= $pass);
	}

	#[\Override]
	public function count(string $userId, string $connectionId): int {
		return count(array_filter($this->rows, static fn (array $row): bool => $row['user'] === $userId && $row['connection'] === $connectionId));
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->rows = array_filter($this->rows, static fn (array $row): bool => $row['user'] !== $userId);
	}

	/** @return array<string, string> the kind and rule of each asset of the connection, by asset id */
	public function kinds(string $connectionId): array {
		$kinds = [];
		foreach ($this->rows as $row) {
			if ($row['connection'] === $connectionId) {
				$kinds[$row['asset']->assetId] = $row['asset']->kind->value . ($row['asset']->rule === null ? '' : ' by ' . $row['asset']->rule);
			}
		}
		ksort($kinds);
		return $kinds;
	}
}
