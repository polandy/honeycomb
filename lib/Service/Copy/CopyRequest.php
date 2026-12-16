<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyFileKind;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\Domain\Copy\CopyPhoto;
use OCA\Honeycomb\Domain\Copy\CopySource;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Service\Sidecar\SidecarContent;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;

/** A probe or start of a copy, checked whole before anything is read or stored (MOVE-006). */
final readonly class CopyRequest {
	public const int MAX_PHOTOS = 20_000;
	public const int MAX_FILES = 20;

	/** @param non-empty-list<CopyPhoto> $photos */
	private function __construct(
		public RelativePath $target,
		public CopyMode $mode,
		public CopyConflict $conflict,
		public bool $writeDecisions,
		public bool $permanent,
		public array $photos,
	) {
	}

	/**
	 * A probe: the target, the mode and the photos; ETags and XMP are not needed.
	 * @throws InvalidRequestException for a malformed request
	 */
	public static function probe(mixed $target, mixed $what, mixed $pictures): self {
		return new self(RelativePath::fromFolderRequest($target), self::mode($what), CopyConflict::Suffix, false, false, self::photos($pictures, false));
	}

	/**
	 * A start: every field checked, XMP packets included.
	 * @throws InvalidRequestException for a malformed request
	 */
	public static function start(mixed $target, mixed $what, mixed $conflict, mixed $writeDecisions, mixed $permanent, mixed $pictures): self {
		$rule = is_string($conflict) ? CopyConflict::tryFrom($conflict) : null;
		if ($rule === null) {
			throw InvalidRequestException::because(Reason::BadValue, 'conflict must be suffix, skip or replace');
		}
		return new self(RelativePath::fromFolderRequest($target), self::mode($what), $rule, self::flag($writeDecisions, 'writeDecisions'), self::flag($permanent, 'permanent'), self::photos($pictures, true));
	}

	private static function mode(mixed $what): CopyMode {
		return (is_string($what) ? CopyMode::tryFrom($what) : null) ?? throw InvalidRequestException::because(Reason::BadValue, 'what must be whole, jpeg or raw');
	}

	private static function flag(mixed $value, string $name): bool {
		return match ($value) {
			null, false => false,
			true => true,
			default => throw InvalidRequestException::because(Reason::BadValue, "$name must be true or false"),
		};
	}

	/** @return non-empty-list<CopyPhoto> */
	private static function photos(mixed $pictures, bool $full): array {
		if (!is_array($pictures) || !array_is_list($pictures) || $pictures === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a non-empty list');
		}
		if (count($pictures) > self::MAX_PHOTOS) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most ' . self::MAX_PHOTOS . ' pictures');
		}
		$seen = [];
		$photos = [];
		/** @var mixed $picture */
		foreach ($pictures as $picture) {
			$photo = self::photo($picture, $full);
			foreach ($photo->files as $file) {
				if (isset($seen[$file->fileId])) {
					throw InvalidRequestException::because(Reason::Duplicate, "file {$file->fileId} is named twice");
				}
				$seen[$file->fileId] = true;
			}
			$photos[] = $photo;
		}
		return $photos;
	}

	private static function photo(mixed $picture, bool $full): CopyPhoto {
		if (!is_array($picture)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'a picture must be an object');
		}
		$files = $picture['files'] ?? null;
		if (!is_array($files) || !array_is_list($files) || $files === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'files must be a non-empty list');
		}
		if (count($files) > self::MAX_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most ' . self::MAX_FILES . ' files a picture');
		}
		$sources = array_map(static fn (mixed $file): CopySource => self::source($file, $full), $files);
		return new CopyPhoto($sources, $full ? self::xmp($picture['xmp'] ?? null) : null);
	}

	private static function source(mixed $file, bool $full): CopySource {
		if (!is_array($file)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'a file must be an object');
		}
		$fileId = $file['fileId'] ?? null;
		$etag = $file['etag'] ?? ($full ? null : '');
		$kind = is_string($file['kind'] ?? null) ? CopyFileKind::tryFrom($file['kind']) : null;
		if (!is_int($fileId) || $fileId < 1) {
			throw InvalidRequestException::because(Reason::BadFileId, 'fileId must be a positive integer');
		}
		if (!is_string($etag) || ($full && $etag === '')) {
			throw InvalidRequestException::because(Reason::BadEtag, "etag of file $fileId must be text");
		}
		if ($kind === null) {
			throw InvalidRequestException::because(Reason::BadValue, "kind of file $fileId must be raw, rendered or sidecar");
		}
		return new CopySource($fileId, $etag, $kind);
	}

	private static function xmp(mixed $xmp): ?string {
		if ($xmp === null) {
			return null;
		}
		if (!is_string($xmp) || strlen($xmp) > SidecarLimits::MAX_BYTES || !SidecarContent::isPacket($xmp)) {
			throw InvalidRequestException::because(Reason::NotXmp, 'xmp must be an XMP packet of at most ' . SidecarLimits::MAX_BYTES . ' bytes');
		}
		return $xmp;
	}
}
