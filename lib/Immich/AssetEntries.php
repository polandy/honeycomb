<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;

/**
 * Maps Immich's assets to listing entries; an asset of another shape is the version state (IMMICH-002.4, IMMICH-001.16).
 * @psalm-type Entry = array{assetId: string, name: string, takenAt: int, cameraModel: ?string, kind: string, kindRule: ?string, width: ?int, height: ?int, duration: ?float, stackSize: ?int, updatedAt: string, rating: int, colourLabel: ?string, flag: string, keepRaw: bool, written: ?array{flag: string, rating: int, immichRating: ?int}, inNextcloud: bool}
 */
final class AssetEntries {
	private const float MILLISECONDS = 1000.0;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private CopyRecordStore $copies,
		private ClassifiedKinds $kinds,
	) {
	}

	/**
	 * The assets with a verified copy in Nextcloud that are still in Immich.
	 * @param list<mixed> $assets
	 * @return array<string, true>
	 */
	private function inNextcloud(Connection $connection, array $assets): array {
		$ids = array_values(array_filter(array_map(static fn (mixed $asset): mixed => is_array($asset) ? ($asset['id'] ?? null) : null, $assets), is_string(...)));
		$found = [];
		foreach ($ids === [] ? [] : $this->copies->find($connection->user, $connection->id, $ids) as $id => $record) {
			if ($record->removedAt === null && !$record->awaitsSidecar()) {
				$found[$id] = true;
			}
		}
		return $found;
	}

	/**
	 * One entry per picture with its decision, undecided without one: a stack shows as its primary asset only.
	 * @param list<mixed> $assets
	 * @param array<string, AssetDecision> $decisions by asset id
	 * @param Connection $connection whose copy records mark the assets in Nextcloud (IMMICH-009.17)
	 * @param bool $classified whether the connection's assets are classified; until then a screenshot is a photo (IMMICH-006)
	 * @return list<Entry>
	 */
	public function of(array $assets, array $decisions, Connection $connection, bool $classified): array {
		$inNextcloud = $this->inNextcloud($connection, $assets);
		$kinds = $classified ? $this->kinds->of($connection, $assets) : [];
		$entries = [];
		foreach ($assets as $asset) {
			if (!is_array($asset)) {
				throw new ImmichException(ImmichError::Version);
			}
			/** @var mixed $stack */
			$stack = $asset['stack'] ?? null;
			if ($stack !== null && (!is_array($stack) || ($stack['primaryAssetId'] ?? null) !== ($asset['id'] ?? null))) {
				continue;
			}
			$entry = $this->entry($asset, $stack);
			$decision = $decisions[$entry['assetId']] ?? null;
			if ($decision !== null) {
				$entry['rating'] = $decision->rating;
				$entry['colourLabel'] = $decision->colourLabel?->value;
				$entry['flag'] = $decision->flag->value;
				$entry['keepRaw'] = $decision->keepRaw;
				$entry['written'] = $decision->written?->toArray();
			}
			$kind = $kinds[$entry['assetId']] ?? null;
			if ($kind !== null) {
				$entry['kind'] = $kind['kind']->value;
				$entry['kindRule'] = $kind['rule'];
			}
			$entry['inNextcloud'] = isset($inNextcloud[$entry['assetId']]);
			$entries[] = $entry;
		}
		return $entries;
	}

	/**
	 * @param array<array-key, mixed> $asset
	 * @param ?array<array-key, mixed> $stack
	 * @return Entry
	 */
	private function entry(array $asset, ?array $stack): array {
		$facets = AssetFacets::of($asset);
		/** @var mixed $duration */
		$duration = $asset['duration'] ?? null;
		/** @var mixed $stackSize */
		$stackSize = $stack === null ? null : ($stack['assetCount'] ?? null);
		$entry = [
			'assetId' => $facets->assetId,
			'name' => $facets->name,
			'takenAt' => $facets->takenAt,
			'cameraModel' => $facets->cameraModel,
			'kind' => $facets->kind->value,
			'kindRule' => null,
			'width' => $asset['width'] ?? null,
			'height' => $asset['height'] ?? null,
			'duration' => is_int($duration) || is_float($duration) ? (float)$duration / self::MILLISECONDS : $duration,
			'stackSize' => $stackSize,
			'updatedAt' => $facets->updatedAt,
			'rating' => 0,
			'colourLabel' => null,
			'flag' => Flag::Unflagged->value,
			'keepRaw' => false,
			'written' => null,
			'inNextcloud' => false,
		];
		if (($duration !== null && !is_float($entry['duration']))
			|| !$this->isCount($entry['width']) || !$this->isCount($entry['height']) || !$this->isCount($stackSize)) {
			throw new ImmichException(ImmichError::Version);
		}
		/** @var Entry $entry */
		return $entry;
	}

	private function isCount(mixed $value): bool {
		return $value === null || (is_int($value) && $value >= 0);
	}
}
