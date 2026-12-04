<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCP\FilesMetadata\Exceptions\FilesMetadataException;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;

/** Reads the capture times of files from Nextcloud's file metadata, in batches. */
final class CaptureTimes {
	/** The key the Photos app's metadata provider writes the capture time under. */
	public const string KEY = 'photos-original_date_time';
	/** The first of January 1800, before any photograph; an earlier time is a zero date, not a capture. */
	public const int EARLIEST = -5_364_662_400;
	/** File ids per metadata request. */
	private const int BATCH = 1_000;

	public function __construct(
		private IFilesMetadataManager $metadataManager,
	) {
	}

	/**
	 * The capture times of those `$fileIds` that have one, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, int>
	 */
	public function of(array $fileIds): array {
		$times = [];
		foreach (array_chunk($fileIds, self::BATCH) as $chunk) {
			foreach ($this->metadataManager->getMetadataForFiles($chunk) as $fileId => $metadata) {
				$time = self::from($metadata);
				if ($time !== null) {
					$times[$fileId] = $time;
				}
			}
		}
		return $times;
	}

	/** The capture time in `$metadata`, Photos' first, else the RAW header's (ADR 0061); a zero date counts as none. */
	public static function from(?IFilesMetadata $metadata): ?int {
		try {
			$photos = $metadata?->getInt(self::KEY);
		} catch (FilesMetadataException) {
			$photos = null;
		}
		if (self::real($photos)) {
			return $photos;
		}
		$header = RawExif::in($metadata)['DateTimeOriginal'] ?? null;
		return self::real($header) ? $header : null;
	}

	/** @psalm-assert-if-true int $time */
	public static function real(?int $time): bool {
		return $time !== null && $time >= self::EARLIEST;
	}
}
