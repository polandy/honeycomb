<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Preview\OcpJpegDecoder;
use OCA\Honeycomb\Service\Hash\GridPixels;
use PHPUnit\Framework\TestCase;

/** Runs inside the Nextcloud image, where GD decodes the previews. */
final class GridPixelsTest extends TestCase {
	/**
	 * A lossless preview of `$width` × `$height` pixels, white left of `$edge` and black from it.
	 * @psalm-suppress MissingExtensionRequirement Nextcloud itself requires gd.
	 */
	private static function preview(int $width, int $height, int $edge): string {
		$image = imagecreatetruecolor($width, $height);
		self::assertNotFalse($image);
		$white = imagecolorallocate($image, 255, 255, 255);
		self::assertNotFalse($white);
		imagefilledrectangle($image, 0, 0, $edge - 1, $height - 1, $white);
		ob_start();
		imagepng($image);
		return (string)ob_get_clean();
	}

	// spec: SERIES-011.1
	public function testAveragesTheAreaOfEachCellAndHashesLikeTheBrowser(): void {
		$image = (new OcpJpegDecoder())->decode(self::preview(256, 170, 128));
		$this->assertNotNull($image);

		$pixels = GridPixels::of($image);

		$this->assertCount(DifferenceHash::COLUMNS * DifferenceHash::ROWS * 3, $pixels);
		// 256 / 9 px per column: columns 0 to 3 are white, 4 straddles the edge, 5 to 8 are black.
		$this->assertSame([255, 255, 255], array_slice($pixels, 3 * 3, 3));
		$this->assertSame([128, 128, 128], array_slice($pixels, 4 * 3, 3));
		$this->assertSame([0, 0, 0], array_slice($pixels, 5 * 3, 3));
		$this->assertSame('1818181818181818', DifferenceHash::of($pixels));
	}

	// spec: SERIES-011.1
	public function testAPortraitPreviewGivesTheSameGrid(): void {
		$image = (new OcpJpegDecoder())->decode(self::preview(170, 256, 85));
		$this->assertNotNull($image);

		$this->assertSame('1818181818181818', DifferenceHash::of(GridPixels::of($image)));
	}
}
