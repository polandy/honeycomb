<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\ExifReader;
use OCA\Honeycomb\Service\Xmp\JpegXmp;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use PHPUnit\Framework\TestCase;

/** The readers of the match keys: EXIF from JPEG and DNG, document ids from XMP (SELFOLDERS-002, ADR 0105). */
final class HeaderReadersTest extends TestCase {
	private const string LIGHTROOM_ORIGINAL = 'xmp.did:6f1c2e3a-0b0c-4d5e-8f90-a1b2c3d4e5f6';
	private const string LIGHTROOM_EXPORT = 'xmp.did:0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d';
	private const string CAMERA_ORIGINAL = '8D5C7E1A0F3B2C4D6E7F8091A2B3C4D5';

	private static function fixture(string $name): string {
		return Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
	}

	private static function embedded(string $jpeg): ?string {
		return (new JpegXmp())->packet(MemoryStream::of($jpeg));
	}

	// spec: SELFOLDERS-002.3
	public function testReadsTheThreeExifFieldsOfACameraJpeg(): void {
		$facts = (new ExifReader())->read(self::fixture('camera.jpg'));

		$this->assertEquals(new ExifKey('2009:05:01 10:00:00', '12', '2051234', '3107'), $facts->key);
		$this->assertNull($facts->xmp);
	}

	// spec: SELFOLDERS-002.3
	public function testAKeyWithAMissingFieldIsNoKey(): void {
		$this->assertNull((new ExifReader())->read(self::fixture('camera-no-number.jpg'))->key);
		$this->assertNull((new ExifReader())->read(self::fixture('digikam.jpg'))->key);
		$this->assertNull(ExifKey::of('2009:05:01 10:00:00', null, ' ', '1'));
	}

	// spec: SELFOLDERS-002.3
	public function testReadsTheKeyAndTheXmpPacketOfADng(): void {
		$facts = (new ExifReader())->read(self::fixture('camera.dng'));

		$this->assertEquals(new ExifKey('2011:03:04 05:06:07', null, '4455', '42'), $facts->key);
		$this->assertNotNull($facts->xmp);
		$this->assertSame([self::LIGHTROOM_ORIGINAL, self::CAMERA_ORIGINAL], DocumentIds::fromPacket($facts->xmp)->own);
	}

	// spec: SELFOLDERS-002.18
	public function testAMalformedFileHasNoKey(): void {
		$reader = new ExifReader();

		$this->assertNull($reader->read(self::fixture('not-a-photo.jpg'))->key);
		$this->assertNull($reader->read('')->key);
		$this->assertNull($reader->read("II*\x00\xFF\xFF\xFF\x7F")->key);
		$this->assertNull($reader->read("MM\x00*\x00\x00\x00\x08\x00\x01")->key);
	}

	// spec: SELFOLDERS-002.3
	public function testTheSubsecondsTakePartOnlyWhenBothHaveThem(): void {
		$withSubsec = new ExifKey('2009:05:01 10:00:00', '12', '2051234', '3107');

		$this->assertTrue($withSubsec->matches(new ExifKey('2009:05:01 10:00:00', null, '2051234', '3107')));
		$this->assertFalse($withSubsec->matches(new ExifKey('2009:05:01 10:00:00', '13', '2051234', '3107')));
		$this->assertFalse($withSubsec->matches(new ExifKey('2009:05:01 10:00:00', '12', '2051234', '3108')));
		$this->assertSame("2009:05:01 10:00:00\x1F2051234\x1F3107", $withSubsec->index());
	}

	// spec: SELFOLDERS-002.1
	public function testReadsTheLightroomIdsAndTheSourceOfAnExport(): void {
		$packet = self::embedded(self::fixture('lightroom-export.jpg'));
		$this->assertNotNull($packet);
		$ids = DocumentIds::fromPacket($packet);

		$this->assertSame([self::LIGHTROOM_EXPORT, self::CAMERA_ORIGINAL], $ids->own);
		$this->assertSame([self::LIGHTROOM_ORIGINAL], $ids->derived);
	}

	// spec: SELFOLDERS-002.1
	public function testReadsElementFormAndOtherPrefixesButNoIngredient(): void {
		$packet = self::embedded(self::fixture('digikam.jpg'));
		$this->assertNotNull($packet);
		$ids = DocumentIds::fromPacket($packet);

		$this->assertSame(['uuid:3f2504e0-4f89-11d3-9a0c-0305e82c3301'], $ids->own);
		$this->assertSame(['uuid:derived-from-digikam'], $ids->derived);
	}

	// spec: SELFOLDERS-002.1
	public function testReadsTheIdsOfALightroomSidecar(): void {
		$ids = DocumentIds::fromPacket(Fixture::read(__DIR__ . '/../../fixtures/xmp/corpus/lightroom-classic.xmp'));

		$this->assertSame(['xmp.did:00000000-0000-4000-8000-000000000001', '0123456789ABCDEF0123456789ABCDEF'], $ids->own);
		$this->assertSame([], $ids->derived);
	}

	// spec: SELFOLDERS-002.18
	public function testABrokenPacketHasNoIds(): void {
		$ids = DocumentIds::fromPacket('<x:xmpmeta><rdf:RDF');

		$this->assertSame([], $ids->own);
		$this->assertSame([], $ids->derived);
		$this->assertNull(self::embedded(self::fixture('camera.jpg')));
	}

	public function testMergesIdsWithoutDuplicates(): void {
		$merged = (new DocumentIds(['a', 'b'], ['c']))->with(new DocumentIds(['b', 'd'], ['c', 'e']));

		$this->assertSame(['a', 'b', 'd'], $merged->own);
		$this->assertSame(['c', 'e'], $merged->derived);
		$this->assertSame(['a', 'b', 'd', 'c', 'e'], $merged->all());
	}
}
