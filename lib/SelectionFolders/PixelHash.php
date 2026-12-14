<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** SHA-256 of a photo's decoded pixels with its width and height, decoded by GD at full size (ADR 0106). */
final readonly class PixelHash {
	/** The largest photo decoded; a larger one gets no pixel hash (SELFOLDERS-002.6). */
	public const int MAX_PIXELS = 60_000_000;

	public function __construct(
		private int $maxPixels = self::MAX_PIXELS,
	) {
	}

	/** The pixel hash; null when the photo is larger than the limit or GD cannot decode it. */
	public function of(string $bytes): ?string {
		$size = $bytes === '' ? false : @getimagesizefromstring($bytes);
		if ($size === false || $this->maxPixels < $size[0] * $size[1]) {
			return null;
		}
		$image = @imagecreatefromstring($bytes);
		if ($image === false) {
			return null;
		}
		imagepalettetotruecolor($image);
		ob_start();
		$written = imagegd($image);
		$pixels = (string)ob_get_clean();
		return $written ? hash('sha256', $pixels) : null;
	}
}
