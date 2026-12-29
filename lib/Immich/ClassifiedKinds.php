<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** What the classification tells the listing and the counts about a connection's assets (IMMICH-006, ADR 0077). */
final readonly class ClassifiedKinds {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ClassificationStates $states,
		private ClassificationStore $store,
		private KindClassifier $classifier,
	) {
	}

	/** Whether the first pass has finished and its assets are still there; until then the classified kinds are not available. */
	public function areReady(Connection $connection): bool {
		$state = $this->states->get($connection);
		return $state->finishedPass !== null && ($state->assets === 0 || $this->store->holds($connection->id));
	}

	/**
	 * The kind and matched rule of each photo of Immich's answer: the stored one, which a rename changes with the next pass only, else the classifier's own.
	 * @param list<mixed> $items
	 * @return array<string, array{kind: AssetKind, rule: ?string}> by asset id, without live photos and videos
	 */
	public function of(Connection $connection, array $items): array {
		$photos = array_filter(array_map(AssetFacets::of(...), $items), static fn (AssetFacets $asset): bool => $asset->kind === AssetKind::Photo);
		$stored = $photos === [] ? [] : $this->store->find($connection->user, $connection->id, array_values(array_map(static fn (AssetFacets $asset): string => $asset->assetId, $photos)));
		$kinds = [];
		foreach ($photos as $asset) {
			$rule = $this->classifier->ruleFor($asset);
			$found = $rule->kind ?? AssetKind::Photo;
			$kind = ($stored[$asset->assetId] ?? null)->kind ?? $found;
			$kinds[$asset->assetId] = ['kind' => $kind, 'rule' => ($stored[$asset->assetId] ?? null)->rule ?? ($kind === $found ? $rule?->name : null)];
		}
		return $kinds;
	}

	/**
	 * How many assets of each chosen kind pass the time and device filters.
	 * @return array<string, int> by kind
	 */
	public function counts(Connection $connection, ListingFilters $filters): array {
		return $this->store->counts($connection->user, $connection->id, $filters);
	}

	/**
	 * The assets of a classified kind among the given ones.
	 * @param list<string> $assetIds
	 * @return list<ClassifiedAsset>
	 */
	public function among(Connection $connection, array $assetIds): array {
		$stored = $assetIds === [] ? [] : $this->store->find($connection->user, $connection->id, $assetIds);
		return array_values(array_filter($stored, static fn (ClassifiedAsset $asset): bool => in_array($asset->kind, AssetKind::CLASSIFIED, true)));
	}
}
