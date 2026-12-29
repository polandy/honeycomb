<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** One Immich asset as the classification stores it: its facets with the classified kind and the matched rule (IMMICH-006). */
final readonly class ClassifiedAsset {
	/** The widths of the table's columns, in characters. */
	private const int CAMERA_MODEL_LENGTH = 128;
	private const int UPDATED_AT_LENGTH = 32;

	public function __construct(
		public string $assetId,
		public int $takenAt,
		public ?string $cameraModel,
		public AssetKind $kind,
		public ?string $rule,
		public string $updatedAt,
	) {
	}

	/** The asset under the rule that matched it, or as Immich tells it without one; texts are cut to their columns, so one asset never stops a pass. */
	public static function of(AssetFacets $asset, ?KindRule $rule): self {
		return new self($asset->assetId, $asset->takenAt, $asset->cameraModel === null ? null : mb_substr($asset->cameraModel, 0, self::CAMERA_MODEL_LENGTH), $rule === null ? $asset->kind : $rule->kind, $rule?->name, mb_substr($asset->updatedAt, 0, self::UPDATED_AT_LENGTH));
	}
}
