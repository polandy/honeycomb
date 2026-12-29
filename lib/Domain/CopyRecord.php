<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One verified copy of an Immich asset in the user's files: its picture, file, size, SHA-1 and etag, and when it left Immich (ADR 0103). */
final readonly class CopyRecord {
	/** The member count of a placed picture whose sidecar is not written yet: no count of records matches it, so it stays in Immich (IMMICH-008.29). */
	public const int AWAITS_SIDECAR = 0;

	public function __construct(
		public string $assetId,
		/** The asset id of the picture's first member; every member of a pair shares it. */
		public string $pictureId,
		/** How many assets the picture has, so a member without a record keeps the picture in Immich. */
		public int $members,
		public int $fileId,
		public int $size,
		/** Immich's SHA-1 of the original, base64. */
		public string $checksum,
		public string $etag,
		/** A live photo's motion part, which Immich trashes with its still. */
		public bool $motion,
		/** When the asset went to Immich's trash, null while it is in Immich. */
		public ?int $removedAt = null,
	) {
	}

	/** Whether the file is placed but honeycomb still owes it its sidecar, so it is no verified copy. */
	public function awaitsSidecar(): bool {
		return $this->members === self::AWAITS_SIDECAR;
	}

	/** Whether the file is the one still owed its sidecar. */
	public function isAwaitingFor(int $fileId): bool {
		return $this->awaitsSidecar() && $this->fileId === $fileId;
	}
}
