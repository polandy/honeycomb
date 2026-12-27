<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** SHA-256 of a photo's decoded pixels with its width, height and EXIF orientation, decoded by GD at full size (ADR 0106). */
final readonly class PixelHash {
	/** The largest photo decoded; a larger one gets no pixel hash (SELFOLDERS-002.6). */
	public const int MAX_PIXELS = 60_000_000;

	/** What a hash of the current format starts with; the first one, bare hex, left the orientation out. */
	private const string FORMAT = '2:';

	public function __construct(
		private int $maxPixels = self::MAX_PIXELS,
		private ExifReader $exif = new ExifReader(),
	) {
	}

	/** Whether a stored pixel hash is of the current format; another one is taken again. */
	public static function isCurrent(string $hash): bool {
		return str_starts_with($hash, self::FORMAT);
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
		if (!$written) {
			return null;
		}
		$context = hash_init('sha256');
		hash_update($context, $this->exif->read($bytes)->orientation . "\n");
		hash_update($context, $pixels);
		return self::FORMAT . base64_encode(hash_final($context, true));
	}
}
