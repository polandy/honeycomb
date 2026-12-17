<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\ExifReader;
use OCA\Honeycomb\SelectionFolders\PhotoHead;
use OCA\Honeycomb\Service\Xmp\JpegXmp;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use PHPUnit\Framework\TestCase;

/** The head of a photo the scan reads: a JPEG's segments up to its image data, else the first bytes (SELFOLDERS-002.26). */
final class PhotoHeadTest extends TestCase {
	private static function fixture(string $name): string {
		return Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
	}

	/** The JPEG's bytes up to and with its start-of-scan marker. */
	private static function upToScan(string $jpeg): int {
		$at = 2;
		while (ord($jpeg[$at + 1]) !== 0xDA) {
			$at += 2 + ((ord($jpeg[$at + 2]) << 8) | ord($jpeg[$at + 3]));
		}
		return $at;
	}

	// spec: SELFOLDERS-002.26
	public function testAJpegIsReadOnlyUpToItsImageDataAndKeepsItsKeyAndIds(): void {
		$jpeg = self::fixture('camera.jpg') . str_repeat("\x55", 2_000_000);
		$stream = MemoryStream::of($jpeg);

		$head = (new PhotoHead())->read($stream);

		$this->assertSame(substr($jpeg, 0, self::upToScan($jpeg)), $head);
		$this->assertSame(self::upToScan($jpeg) + 2, ftell($stream));
		$this->assertEquals(new ExifKey('2009:05:01 10:00:00', '12', 'Maker', 'Body One'), (new ExifReader())->read($head)->key);
	}

	// spec: SELFOLDERS-002.26
	public function testTheEmbeddedXmpComesFromTheSameRead(): void {
		$export = self::fixture('lightroom-export.jpg');

		$xmp = (new ExifReader())->read((new PhotoHead())->read(MemoryStream::of($export)))->xmp;

		$this->assertNotNull($xmp);
		$this->assertSame((new JpegXmp())->packet(MemoryStream::of($export)), $xmp);
		$ids = DocumentIds::fromPacket($xmp);
		$this->assertSame([['xmp.did:0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d'], ['8D5C7E1A0F3B2C4D6E7F8091A2B3C4D5']], [$ids->document, $ids->original]);
	}

	// spec: SELFOLDERS-002.26
	public function testARawOrSidecarIsReadUpToTheHeadSize(): void {
		$dng = self::fixture('camera.dng') . str_repeat("\x00", 2 * PhotoHead::MAX_BYTES);

		$head = (new PhotoHead())->read(MemoryStream::of($dng));

		$this->assertSame(substr($dng, 0, PhotoHead::MAX_BYTES), $head);
		$this->assertNotNull((new ExifReader())->read($head)->xmp);
	}

	// spec: SELFOLDERS-002.26
	public function testACutOffJpegAndAnEmptyFileGiveWhatThereIs(): void {
		$jpeg = self::fixture('camera.jpg');
		$cut = substr($jpeg, 0, 40);

		$this->assertSame($cut, (new PhotoHead())->read(MemoryStream::of($cut)));
		$this->assertSame('', (new PhotoHead())->read(MemoryStream::of('')));
		$this->assertNull((new ExifReader())->read('')->key);
	}
}
