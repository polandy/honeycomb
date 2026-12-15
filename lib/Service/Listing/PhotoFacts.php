<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;

/** Reads the capture time, camera, pixel size, EXIF `Software` and `SubSecTimeOriginal` of files from Nextcloud's file metadata, for the duplicate gates (DUPLICATES-002). */
final class PhotoFacts {
	/** File ids per metadata request. */
	private const int BATCH = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IFilesMetadataManager $metadataManager,
	) {
	}

	/**
	 * The facts of every file of `$fileIds`, each value null where the metadata has none.
	 * @param list<int> $fileIds
	 * @return array<int, array{captureTime: ?int, camera: ?string, width: ?int, height: ?int, software: ?string, subSec: ?string}>
	 */
	public function of(array $fileIds): array {
		$facts = [];
		foreach (array_chunk($fileIds, self::BATCH) as $chunk) {
			$metadata = $this->metadataManager->getMetadataForFiles($chunk);
			foreach ($chunk as $fileId) {
				$facts[$fileId] = self::from($metadata[$fileId] ?? null);
			}
		}
		return $facts;
	}

	/** @return array{captureTime: ?int, camera: ?string, width: ?int, height: ?int, software: ?string, subSec: ?string} */
	private static function from(?IFilesMetadata $metadata): array {
		$size = EntryFactory::arrayOf($metadata, EntryFactory::SIZE);
		$width = EntryFactory::intOrNull($size['width'] ?? null);
		$height = EntryFactory::intOrNull($size['height'] ?? null);
		$ifd0 = EntryFactory::arrayOf($metadata, EntryFactory::IFD0);
		$software = isset($ifd0['Software']) && is_string($ifd0['Software']) ? trim($ifd0['Software']) : '';
		$exif = EntryFactory::arrayOf($metadata, EntryFactory::EXIF);
		return [
			'captureTime' => CaptureTimes::from($metadata),
			'camera' => EntryFactory::camera($ifd0) ?? EntryFactory::camera(RawExif::in($metadata)),
			'width' => $width !== null && $height !== null ? $width : null,
			'height' => $width !== null && $height !== null ? $height : null,
			'software' => $software === '' ? null : $software,
			'subSec' => isset($exif['SubSecTimeOriginal']) && (is_string($exif['SubSecTimeOriginal']) || is_int($exif['SubSecTimeOriginal'])) ? (string)$exif['SubSecTimeOriginal'] : null,
		];
	}
}
