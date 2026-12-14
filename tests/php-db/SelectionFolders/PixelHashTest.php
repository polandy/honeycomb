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
		$this->assertMatchesRegularExpression('/^[0-9a-f]{64}$/', (string)$hash);
		$this->assertSame($hash, (new PixelHash())->of($resaved));
	}

	// spec: SELFOLDERS-002.5
	public function testOneOtherPixelHashesOtherwise(): void {
		$this->assertNotSame((new PixelHash())->of(self::fixture('camera.jpg')), (new PixelHash())->of(self::fixture('edited-one-pixel.jpg')));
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
