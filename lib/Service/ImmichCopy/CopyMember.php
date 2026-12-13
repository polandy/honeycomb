<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** One member file of a copied picture: its extension, the original's size and SHA-1 (base64), and its Immich asset when it is copied. */
final readonly class CopyMember {
	public function __construct(
		public string $extension,
		public int $size,
		public string $checksum,
		public ?string $assetId = null,
	) {
	}
}
