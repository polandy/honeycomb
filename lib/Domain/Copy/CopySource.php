<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** One file of a photo to copy: its id, the ETag of the start and its kind. */
final readonly class CopySource {
	public function __construct(
		public int $fileId,
		public string $etag,
		public CopyFileKind $kind,
	) {
	}

	/** @return array{fileId: int, etag: string, kind: string} the stored form */
	public function toArray(): array {
		return ['fileId' => $this->fileId, 'etag' => $this->etag, 'kind' => $this->kind->value];
	}

	/** The stored form read back; a broken row reads as an unknown file, which fails `notFound`. */
	public static function fromArray(mixed $row): self {
		$row = is_array($row) ? $row : [];
		$kind = is_string($row['kind'] ?? null) ? CopyFileKind::tryFrom($row['kind']) : null;
		return new self(is_int($row['fileId'] ?? null) ? $row['fileId'] : 0, is_string($row['etag'] ?? null) ? $row['etag'] : '', $kind ?? CopyFileKind::Rendered);
	}
}
