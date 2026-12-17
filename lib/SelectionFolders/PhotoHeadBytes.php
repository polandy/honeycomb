<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What one read of a photo's head found: its bytes and a JPEG's embedded XMP packet. */
final readonly class PhotoHeadBytes {
	public function __construct(
		public string $bytes,
		public ?string $xmp,
	) {
	}
}
