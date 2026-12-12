<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Preview;

/** Decodes with GD, which Nextcloud's image handling needs anyway; the php-db tests cover it. */
final class GdPreviewPixels implements PreviewPixels {
	private const int RGB = 0xffffff;

	#[\Override]
	public function read(string $bytes): ?PixelGrid {
		if ($bytes === '' || getimagesizefromstring($bytes) === false) {
			return null;
		}
		$image = imagecreatefromstring($bytes);
		if ($image === false) {
			return null;
		}
		imagepalettetotruecolor($image);
		$width = imagesx($image);
		$height = imagesy($image);
		$rgb = [];
		for ($y = 0; $y < $height; $y++) {
			for ($x = 0; $x < $width; $x++) {
				$colour = imagecolorat($image, $x, $y);
				if ($colour === false) {
					return null;
				}
				$rgb[] = $colour & self::RGB;
			}
		}
		return new PixelGrid($width, $height, $rgb);
	}
}
