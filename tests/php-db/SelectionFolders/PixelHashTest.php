<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\PixelHash;
use OCA\Honeycomb\Tests\Fixture;
use PHPUnit\Framework\TestCase;

/** GD runs in the Nextcloud image only, as GdPreviewPixelsTest. The hash of the decoded pixels that tells a re-encoded copy from an edited one (SELFOLDERS-002.5, 002.6, ADR 0106). */
final class PixelHashTest extends TestCase {
	private static function fixture(string $name): string {
		return Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
	}

	// spec: SELFOLDERS-002.5
	public function testEqualPixelsOfOtherBytesHashAlike(): void {
		$original = self::fixture('lightroom-original.jpg');
		$resaved = self::fixture('resaved.jpg');
		$this->assertNotSame(hash('sha256', $original), hash('sha256', $resaved));

		$hash = (new PixelHash())->of($original);
		$this->assertMatchesRegularExpression('/^2:[A-Za-z0-9+\/]{43}=$/', (string)$hash);
		$this->assertSame($hash, (new PixelHash())->of($resaved));
	}

	// spec: SELFOLDERS-002.5
	public function testOneOtherPixelHashesOtherwise(): void {
		$this->assertNotSame((new PixelHash())->of(self::fixture('camera.jpg')), (new PixelHash())->of(self::fixture('edited-one-pixel.jpg')));
	}

	/** The JPEG with an Exif segment first that states the orientation. */
	private static function turned(string $jpeg, int $orientation): string {
		$exif = "Exif\x00\x00MM\x00*\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01" . pack('n', $orientation) . "\x00\x00\x00\x00\x00\x00";
		return substr($jpeg, 0, 2) . "\xFF\xE1" . pack('n', strlen($exif) + 2) . $exif . substr($jpeg, 2);
	}

	// spec: SELFOLDERS-002.36
	public function testALosslessRotationHashesOtherwise(): void {
		$photo = self::fixture('camera.jpg');
		$upright = (new PixelHash())->of(self::turned($photo, 1));

		$this->assertNotNull($upright);
		$this->assertNotSame($upright, (new PixelHash())->of(self::turned($photo, 6)));
		$this->assertNotSame((new PixelHash())->of(self::turned($photo, 8)), (new PixelHash())->of(self::turned($photo, 6)));
		$this->assertSame($upright, (new PixelHash())->of($photo));
	}

	// spec: SELFOLDERS-002.6
	public function testAFileGdCannotDecodeHasNoPixelHash(): void {
		$this->assertNull((new PixelHash())->of(self::fixture('not-a-photo.jpg')));
		$this->assertNull((new PixelHash())->of(''));
	}

	// spec: SELFOLDERS-002.6
	public function testAFileAboveTheLimitIsNotDecoded(): void {
		$this->assertNull((new PixelHash(191))->of(self::fixture('camera.jpg')));
		$this->assertNotNull((new PixelHash(192))->of(self::fixture('camera.jpg')));
		$this->assertSame(60_000_000, PixelHash::MAX_PIXELS);
	}
}
