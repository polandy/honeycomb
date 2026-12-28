<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What the head of a photo holds for the match: the EXIF key, the XMP packet a DNG or a JPEG embeds and the EXIF orientation, 1 to 8. */
final readonly class ExifFacts {
	/** The EXIF orientation of a photo shown as stored. */
	public const int UPRIGHT = 1;

	public function __construct(
		public ?ExifKey $key,
		public ?string $xmp,
		public int $orientation = self::UPRIGHT,
	) {
	}
}
