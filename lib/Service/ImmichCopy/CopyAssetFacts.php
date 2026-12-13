<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;

/** What a copy needs of one Immich asset: its original's name, size and SHA-1, its local capture time and camera (IMMICH-008). */
final readonly class CopyAssetFacts {
	public function __construct(
		public string $assetId,
		public string $name,
		public int $size,
		/** Immich's checksum: the original's SHA-1, base64. */
		public string $checksum,
		/** The capture time in the photo's own local time, as Unix seconds read as UTC. */
		public int $takenAt,
		public ?string $make,
		public ?string $model,
		public AssetKind $kind,
		/** The hidden motion part of a live photo, else null. */
		public ?string $motionId,
	) {
	}

	/**
	 * The facts of one asset of Immich's search answer; one without name, size or checksum does not fit.
	 * @throws ImmichException with `Version`
	 */
	public static function fromAsset(mixed $asset): self {
		if (!is_array($asset)) {
			throw new ImmichException(ImmichError::Version);
		}
		/** @var array<array-key, mixed> $exif */
		$exif = is_array($asset['exifInfo'] ?? null) ? $asset['exifInfo'] : [];
		$id = $asset['id'] ?? null;
		$name = $asset['originalFileName'] ?? null;
		$size = $exif['fileSizeInByte'] ?? null;
		$checksum = $asset['checksum'] ?? null;
		/** @var mixed $motion */
		$motion = $asset['livePhotoVideoId'] ?? null;
		$taken = self::seconds($asset['localDateTime'] ?? null) ?? self::seconds($asset['fileCreatedAt'] ?? null);
		if (!is_string($id) || !is_string($name) || !is_int($size) || $size < 0 || !is_string($checksum) || $taken === null) {
			throw new ImmichException(ImmichError::Version);
		}
		$kind = match ($asset['type'] ?? null) {
			'VIDEO' => AssetKind::Video,
			'IMAGE' => is_string($motion) ? AssetKind::Live : AssetKind::Photo,
			default => throw new ImmichException(ImmichError::Version),
		};
		return new self($id, $name, $size, $checksum, $taken, self::text($exif['make'] ?? null), self::text($exif['model'] ?? null), $kind, is_string($motion) ? $motion : null);
	}

	/**
	 * The facts as the client reads them.
	 * @return array{assetId: string, name: string, size: int, checksum: string, takenAt: int, make: ?string, model: ?string, kind: string, motionId: ?string}
	 */
	public function toArray(): array {
		return ['assetId' => $this->assetId, 'name' => $this->name, 'size' => $this->size, 'checksum' => $this->checksum, 'takenAt' => $this->takenAt, 'make' => $this->make, 'model' => $this->model, 'kind' => $this->kind->value, 'motionId' => $this->motionId];
	}

	/** An Immich time without its zone read as UTC seconds, null when it is none. */
	private static function seconds(mixed $time): ?int {
		if (!is_string($time) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/', $time, $match) !== 1) {
			return null;
		}
		$date = \DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s', $match[0], new \DateTimeZone('UTC'));
		return $date === false ? null : $date->getTimestamp();
	}

	private static function text(mixed $value): ?string {
		return is_string($value) && trim($value) !== '' ? trim($value) : null;
	}
}
