<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\ListingFilters;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCP\DB\Exception as DbException;

/** The classified assets in memory, keyed by connection and asset like their unique index; it knows only the decisions it is given. */
final class FakeClassificationStore implements ClassificationStore {
	/** @var array<string, array{user: string, connection: string, asset: ClassifiedAsset, pass: int}> */
	public array $rows = [];
	/** Whether the rows' users decided every asset, so no other user of the connection takes one over. */
	public bool $decided = false;
	/** How many `record()` calls still fail, as a decision winning the insert would. */
	public int $failures = 0;
	/** The decisions a page is filtered by, none when null. */
	public ?FakeImmichDecisionStore $decisions = null;

	#[\Override]
	public function record(string $userId, string $connectionId, array $assets, int $pass): void {
		if ($this->failures > 0) {
			--$this->failures;
			throw new FakeDbException(DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION);
		}
		foreach ($assets as $asset) {
			$this->rows["$connectionId/{$asset->assetId}"] = ['user' => $this->decided ? $this->rows["$connectionId/{$asset->assetId}"]['user'] ?? $userId : $userId, 'connection' => $connectionId, 'asset' => $asset, 'pass' => $pass];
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
	public function find(string $userId, string $connectionId, array $assetIds): array {
		return array_intersect_key($this->of($userId, $connectionId), array_flip($assetIds));
	}

	#[\Override]
	public function page(string $userId, string $connectionId, ListingFilters $filters, ?array $after, int $limit): array {
		$assets = $this->of($userId, $connectionId);
		$decisions = $this->decisions?->find($userId, $connectionId, array_keys($assets)) ?? [];
		$assets = array_filter($assets, static function (ClassifiedAsset $asset) use ($filters, $after, $decisions): bool {
			$decision = $decisions[$asset->assetId] ?? null;
			return in_array($asset->kind, $filters->storedKinds(), true) && $filters->admitsFacets($asset->takenAt, $asset->cameraModel)
				&& ($decision === null || $filters->admits($decision->flag, $decision->rating, $decision->colourLabel))
				&& ($after === null || [$asset->takenAt, $asset->assetId] < [$after['takenAt'], $after['assetId']]);
		});
		usort($assets, static fn (ClassifiedAsset $a, ClassifiedAsset $b): int => [$b->takenAt, $b->assetId] <=> [$a->takenAt, $a->assetId]);
		return array_column(array_slice($assets, 0, $limit), 'takenAt', 'assetId');
	}

	#[\Override]
	public function counts(string $userId, string $connectionId, ListingFilters $filters): array {
		$passing = array_filter($this->of($userId, $connectionId), static fn (ClassifiedAsset $asset): bool => in_array($asset->kind, $filters->storedKinds(), true) && $filters->admitsFacets($asset->takenAt, $asset->cameraModel));
		return array_count_values(array_map(static fn (ClassifiedAsset $asset): string => $asset->kind->value, $passing));
	}

	/** @return array<string, ClassifiedAsset> by asset id */
	private function of(string $userId, string $connectionId): array {
		$rows = array_filter($this->rows, static fn (array $row): bool => $row['user'] === $userId && $row['connection'] === $connectionId);
		return array_column(array_column($rows, 'asset'), null, 'assetId');
	}

	#[\Override]
	public function holds(string $connectionId): bool {
		return in_array($connectionId, array_column($this->rows, 'connection'), true);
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
