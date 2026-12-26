<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichSearchFilter;

/** Reads from Immich what a copy needs of assets, the motion parts of live photos with them (IMMICH-008.2). */
final class ImmichCopyFacts {
	/** The most assets one request names, one search block (IMMICH-004.5). */
	public const int MAX_ASSETS = 100;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
	) {
	}

	/**
	 * The asset ids of a request: 1 to MAX_ASSETS distinct Immich ids.
	 * @return non-empty-list<string>
	 * @throws InvalidRequestException
	 */
	public static function idsFromRequest(mixed $assetIds): array {
		if (!is_array($assetIds) || !array_is_list($assetIds) || $assetIds === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'assetIds must be a non-empty list');
		}
		if (count($assetIds) > self::MAX_ASSETS) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most ' . self::MAX_ASSETS . ' asset ids');
		}
		$ids = [];
		foreach ($assetIds as $id) {
			if (!is_string($id) || preg_match(AssetDecision::ASSET_ID, $id) !== 1) {
				throw InvalidRequestException::because(Reason::BadValue, 'an asset id must be an Immich id');
			}
			$ids[] = $id;
		}
		if (count(array_unique($ids)) !== count($ids)) {
			throw InvalidRequestException::because(Reason::Duplicate, 'an asset id is named twice');
		}
		return $ids;
	}

	/**
	 * The facts of the assets Immich still holds outside its trash, and of their motion parts, by asset id; an id Immich no longer holds is missing.
	 * @param non-empty-list<string> $assetIds
	 * @return array<string, CopyAssetFacts>
	 */
	public function of(Connection $connection, array $assetIds): array {
		$facts = $this->search($connection, $assetIds, $this->filter->copyable(...));
		$motions = array_values(array_diff(array_filter(array_map(static fn (CopyAssetFacts $each): ?string => $each->motionId, $facts)), array_keys($facts)));
		return $motions === [] ? $facts : [...$facts, ...$this->search($connection, $motions, $this->filter->copyable(...))];
	}

	/**
	 * The facts of the assets Immich still holds, in its trash or archive too, by asset id (IMMICH-009.8).
	 * @param non-empty-list<string> $assetIds
	 * @return array<string, CopyAssetFacts>
	 */
	public function held(Connection $connection, array $assetIds): array {
		return $this->search($connection, $assetIds, $this->filter->heldByIds(...));
	}

	/**
	 * @param non-empty-list<string> $assetIds
	 * @param \Closure(non-empty-list<string>): array<string, mixed> $filter
	 * @return array<string, CopyAssetFacts>
	 */
	private function search(Connection $connection, array $assetIds, \Closure $filter): array {
		$facts = [];
		foreach (array_chunk($assetIds, self::MAX_ASSETS) as $block) {
			$page = $this->client->search($connection, ['filter' => $filter($block), 'size' => count($block), 'withExif' => true]);
			/** @var mixed $item */
			foreach ($page['items'] as $item) {
				$each = CopyAssetFacts::fromAsset($item);
				if (in_array($each->assetId, $block, true)) {
					$facts[$each->assetId] = $each;
				}
			}
		}
		return $facts;
	}
}
