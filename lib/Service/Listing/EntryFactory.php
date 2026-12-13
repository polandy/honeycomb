<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\QualityValue;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\QualityStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCP\FilesMetadata\Exceptions\FilesMetadataException;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;

/** Turns files into entries, reading their EXIF basics from Nextcloud's file metadata. */
final class EntryFactory {
	// Keys written by the Photos app's metadata providers.
	public const SIZE = 'photos-size';
	public const IFD0 = 'photos-ifd0';
	private const EXIF = 'photos-exif';

	public function __construct(
		private IFilesMetadataManager $metadataManager,
		private VisualHashStore $visualHashes,
		private FlagStore $flags,
		private QualityStore $quality,
	) {
	}

	/**
	 * Entries of the file cache rows `$files`, from one metadata, one visual hash, one flag and one quality query.
	 * @param list<ListedFile> $files
	 * @return list<Entry>
	 */
	public function create(array $files): array {
		if ($files === []) {
			return [];
		}
		$fileIds = array_map(static fn (ListedFile $file): int => $file->fileId, $files);
		$metadata = $this->metadataManager->getMetadataForFiles($fileIds);
		$hashes = $this->visualHashes->find($fileIds);
		$flags = $this->flags->find($fileIds);
		$quality = $this->quality->find($fileIds);
		return array_map(
			fn (ListedFile $file): Entry => $this->entry($file, $metadata[$file->fileId] ?? null, $hashes[$file->fileId] ?? null, $flags[$file->fileId] ?? null, $quality[$file->fileId] ?? null),
			$files,
		);
	}

	/**
	 * The capture times of the files `$fileIds` that have one, by file id, from the same metadata as their entries.
	 * @param list<int> $fileIds
	 * @return array<int, int>
	 */
	public function captureTimes(array $fileIds): array {
		return (new CaptureTimes($this->metadataManager))->of($fileIds);
	}

	/** A stored hash or quality value counts only while the file is at the etag it was taken from (ADR 0024, ADR 0046). */
	private function entry(ListedFile $file, ?IFilesMetadata $metadata, ?VisualHash $hash, ?FileFlag $flag, ?QualityValue $quality): Entry {
		$size = self::arrayOf($metadata, self::SIZE);
		$width = self::intOrNull($size['width'] ?? null);
		$height = self::intOrNull($size['height'] ?? null);
		$complete = $width !== null && $height !== null;
		$ifd0 = self::arrayOf($metadata, self::IFD0);
		return new Entry(
			$file->fileId,
			$file->path,
			$file->size,
			$file->mtime,
			$file->etag,
			$file->mime,
			CaptureTimes::from($metadata),
			self::intOrNull($ifd0['Orientation'] ?? null),
			$complete ? $width : null,
			$complete ? $height : null,
			self::camera($ifd0) ?? self::camera(RawExif::in($metadata)),
			$hash !== null && $hash->etag === $file->etag ? $hash : null,
			$quality !== null && $quality->etag === $file->etag ? $quality : null,
			Exposure::fromExif(self::arrayOf($metadata, self::EXIF)),
			$flag,
		);
	}

	/**
	 * The array under `$key`, empty when the metadata has none.
	 * @return array<array-key, mixed>
	 */
	public static function arrayOf(?IFilesMetadata $metadata, string $key): array {
		try {
			return $metadata?->getArray($key) ?? [];
		} catch (FilesMetadataException) {
			return [];
		}
	}

	/**
	 * The camera as `Make Model`, null when the IFD0 names neither.
	 * @param array<array-key, mixed> $ifd0
	 */
	public static function camera(array $ifd0): ?string {
		$parts = array_filter(
			array_map(static fn (mixed $part): string => is_string($part) ? trim($part) : '', [$ifd0['Make'] ?? null, $ifd0['Model'] ?? null]),
			static fn (string $part): bool => $part !== '',
		);
		return $parts === [] ? null : implode(' ', $parts);
	}

	/** An integer or a string of digits as an integer, else null. */
	public static function intOrNull(mixed $value): ?int {
		return is_int($value) || (is_string($value) && ctype_digit($value)) ? (int)$value : null;
	}
}
