<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What the head of a photo holds for the match: the EXIF key and the XMP packet a DNG or a JPEG embeds. */
final readonly class ExifFacts {
	public function __construct(
		public ?ExifKey $key,
		public ?string $xmp,
	) {
	}
}
