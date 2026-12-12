<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Preview\GdPreviewPixels;
use OCA\Honeycomb\Preview\PixelGrid;
use PHPUnit\Framework\TestCase;

/** Decodes preview bytes with GD, which the Nextcloud image has and the unit test image lacks (ADR 0097). */
final class GdPreviewPixelsTest extends TestCase {
	/** @param list<list<int>> $rows packed 0xRRGGBB per pixel */
	private static function png(array $rows, bool $palette = false): string {
		$width = count($rows[0]);
		$image = $palette ? imagecreate($width, count($rows)) : imagecreatetruecolor($width, count($rows));
		if ($image === false) {
			throw new \RuntimeException('GD made no image');
		}
		foreach ($rows as $y => $row) {
			foreach ($row as $x => $rgb) {
				imagesetpixel($image, $x, $y, (int)imagecolorallocate($image, ($rgb >> 16) & 0xff, ($rgb >> 8) & 0xff, $rgb & 0xff));
			}
		}
		ob_start();
		imagepng($image);
		return (string)ob_get_clean();
	}

	// spec: DUPLICATES-001.4
	public function testReadsEveryPixelRowByRow(): void {
		$rows = [[0xff0000, 0x00ff00, 0x0000ff], [0x102030, 0xffffff, 0x000000]];

		$this->assertEquals(new PixelGrid(3, 2, [...$rows[0], ...$rows[1]]), (new GdPreviewPixels())->read(self::png($rows)));
	}

	// spec: DUPLICATES-001.4
	public function testReadsAPaletteImageAsItsColours(): void {
		$rows = [[0x123456, 0xabcdef]];

		$this->assertEquals(new PixelGrid(2, 1, $rows[0]), (new GdPreviewPixels())->read(self::png($rows, palette: true)));
	}

	// spec: DUPLICATES-001.7
	public function testBytesThatAreNoImageDecodeToNothing(): void {
		$this->assertNull((new GdPreviewPixels())->read('not an image'));
		$this->assertNull((new GdPreviewPixels())->read(''));
	}
}
