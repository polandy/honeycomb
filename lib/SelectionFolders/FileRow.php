<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** One photo or sidecar file the scan knows, with the values read of its etag (ADR 0104 `files`). */
final readonly class FileRow {
	public const string COPY = 'copy';
	public const string LIBRARY = 'library';
	public const string RENDERED = 'rendered';
	public const string RAW = 'raw';
	public const string SIDECAR = 'sidecar';

	public function __construct(
		public int $fileId,
		public string $kind,
		public int $pictureId,
		public ?int $folderId,
		public string $path,
		public int $size,
		public string $etag,
		public string $role,
		public ?string $readEtag = null,
		public bool $unreadable = false,
		public DocumentIds $documentIds = new DocumentIds(),
		public ?ExifKey $exif = null,
		public ?string $contentHash = null,
		public ?string $pixelHash = null,
		public ?string $pixelEtag = null,
	) {
	}

	/** A file as the listing found it, not read yet. */
	public static function listed(int $fileId, string $kind, int $pictureId, ?int $folderId, string $path, int $size, string $etag, string $role): self {
		return new self($fileId, $kind, $pictureId, $folderId, $path, $size, $etag, $role);
	}

	/** Whether its values are of its current etag. */
	public function isRead(): bool {
		return $this->readEtag === $this->etag;
	}

	/** Whether it is a photo, not a sidecar. */
	public function isPhoto(): bool {
		return $this->role !== self::SIDECAR;
	}

	/** The row with the values read of its current etag. */
	public function withRead(DocumentIds $ids, ?ExifKey $exif, ?string $contentHash, bool $unreadable = false): self {
		return new self($this->fileId, $this->kind, $this->pictureId, $this->folderId, $this->path, $this->size, $this->etag, $this->role, $this->etag, $unreadable, $ids, $exif, $contentHash, $this->pixelHash, $this->pixelEtag);
	}

	/** The row with the pixel hash of its current etag; null when it has none. */
	public function withPixelHash(?string $pixelHash): self {
		return new self($this->fileId, $this->kind, $this->pictureId, $this->folderId, $this->path, $this->size, $this->etag, $this->role, $this->readEtag, $this->unreadable, $this->documentIds, $this->exif, $this->contentHash, $pixelHash, $this->etag);
	}

	/** The row noting that its pixels are about to be decoded, saved before because decoding may end the process (SELFOLDERS-002.46). */
	public function withPixelTry(): self {
		return $this->withPixelHash(PixelHash::TRIED);
	}

	/** Whether decoding its current etag was begun and never came to an end. */
	public function isPixelTryOpen(): bool {
		return $this->hasPixelHash() && $this->pixelHash === PixelHash::TRIED;
	}

	/** Whether a read of it failed before any value was found; one whose hash alone failed keeps the others. */
	public function isLost(): bool {
		return $this->unreadable && $this->exif === null && $this->documentIds->all() === [];
	}

	/** The row with what `$stored` read of the same etag where it lacks it, a hash that failed there included; its own values win. */
	public function filledFrom(self $stored): self {
		if ($stored->etag !== $this->etag) {
			return $this;
		}
		$row = !$this->isRead() && $stored->isRead() ? $stored->relisted($this) : $this;
		$pixels = $row->hasPixelHash() && !($row->isPixelTryOpen() && $stored->hasPixelHash()) ? $row : $stored;
		$contentHash = $row->contentHash ?? ($stored->isRead() ? $stored->contentHash : null);
		$unreadable = $row->unreadable || ($contentHash === null && $stored->isRead() && $stored->unreadable);
		return new self($row->fileId, $row->kind, $row->pictureId, $row->folderId, $row->path, $row->size, $row->etag, $row->role, $row->readEtag, $unreadable, $row->documentIds, $row->exif, $contentHash, $pixels->pixelHash, $pixels->pixelEtag);
	}

	/** The row without a failed read, a missing pixel hash or an open try, so a scan tries those itself (ADR 0131). */
	public function withoutFailures(): self {
		$row = $this->isPixelTryOpen() ? $this->withPixelHash(null) : $this;
		return new self($row->fileId, $row->kind, $row->pictureId, $row->folderId, $row->path, $row->size, $row->etag, $row->role, $row->unreadable ? null : $row->readEtag, false, $row->documentIds, $row->exif, $row->contentHash, $row->pixelHash, $row->pixelHash === null ? null : $row->pixelEtag);
	}

	/** The row that takes a missing pixel hash as not tried, so a new scan tries it with the memory there is then. */
	public function withoutMissingPixels(): self {
		return $this->pixelHash !== null ? $this : new self($this->fileId, $this->kind, $this->pictureId, $this->folderId, $this->path, $this->size, $this->etag, $this->role, $this->readEtag, $this->unreadable, $this->documentIds, $this->exif, $this->contentHash);
	}

	/** The listed row of the current listing, keeping the values read when the etag is the same. */
	public function relisted(self $listed): self {
		$same = $listed->etag === $this->etag;
		return new self($listed->fileId, $listed->kind, $listed->pictureId, $listed->folderId, $listed->path, $listed->size, $listed->etag, $listed->role, $same ? $this->readEtag : null, $same && $this->unreadable, $same ? $this->documentIds : new DocumentIds(), $same ? $this->exif : null, $same ? $this->contentHash : null, $same ? $this->pixelHash : null, $same ? $this->pixelEtag : null);
	}

	/** Whether its pixel hash is of its current etag. */
	public function hasPixelHash(): bool {
		return $this->pixelEtag === $this->etag;
	}
}
