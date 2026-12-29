<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** What honeycomb reads of an Immich asset to list and to classify it; an asset of another shape is the version state (IMMICH-001.16). */
final readonly class AssetFacets {
	private const string DATE = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/';

	/** @param AssetKind $kind one of the kinds Immich tells itself */
	private function __construct(
		public string $assetId,
		public string $name,
		public int $takenAt,
		public ?string $cameraModel,
		public bool $hasCamera,
		public AssetKind $kind,
		public string $updatedAt,
	) {
	}

	/** The facets of one item of Immich's search answer. */
	public static function of(mixed $asset): self {
		if (!is_array($asset)) {
			throw self::unknownShape();
		}
		/** @var mixed $exif */
		$exif = $asset['exifInfo'] ?? null;
		/** @var mixed $make */
		$make = is_array($exif) ? ($exif['make'] ?? null) : null;
		/** @var mixed $model */
		$model = is_array($exif) ? ($exif['model'] ?? null) : null;
		$assetId = $asset['id'] ?? null;
		$name = $asset['originalFileName'] ?? null;
		$updatedAt = $asset['updatedAt'] ?? null;
		if (!is_string($assetId) || !is_string($name) || !is_string($updatedAt) || ($model !== null && !is_string($model))) {
			throw self::unknownShape();
		}
		return new self($assetId, $name, self::seconds($asset['fileCreatedAt'] ?? null), $model, ($make ?? '') !== '' || ($model ?? '') !== '', self::kind($asset), $updatedAt);
	}

	private static function kind(array $asset): AssetKind {
		return match ($asset['type'] ?? null) {
			'VIDEO' => AssetKind::Video,
			'IMAGE' => is_string($asset['livePhotoVideoId'] ?? null) ? AssetKind::Live : AssetKind::Photo,
			default => throw self::unknownShape(),
		};
	}

	private static function seconds(mixed $date): int {
		if (!is_string($date) || preg_match(self::DATE, $date) !== 1) {
			throw self::unknownShape();
		}
		return (new \DateTimeImmutable($date))->getTimestamp();
	}

	private static function unknownShape(): ImmichException {
		return new ImmichException(ImmichError::Version);
	}
}
