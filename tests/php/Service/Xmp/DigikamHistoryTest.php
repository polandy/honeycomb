<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Xmp;

use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Service\Xmp\DigikamHistory;
use OCA\Honeycomb\Service\Xmp\JpegXmp;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCP\Files\File;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class DigikamHistoryTest extends TestCase {
	private const string XMP = "http://ns.adobe.com/xap/1.0/\x00";
	private const string EXTENDED = "http://ns.adobe.com/xmp/extension/\x00";
	private const string VERSION = '<rdf:Description digiKam:ImageHistory="&lt;history version=&quot;1&quot;/&gt;"/>';
	/** What digiKam writes into any file it saved, a version or not. */
	private const string UNIQUE_ID = '<rdf:Description digiKam:ImageUniqueID="0123abcd" digiKam:PickLabel="3"/>';

	private int $opened = 0;
	private ?FakeCacheFactory $caches = null;

	private static function segment(int $marker, string $payload): string {
		return "\xFF" . chr($marker) . pack('n', strlen($payload) + 2) . $payload;
	}

	private static function jpeg(string ...$segments): string {
		return "\xFF\xD8" . implode('', $segments) . self::segment(0xDA, "\x01") . "\x12\x34\xFF\xD9";
	}

	/** A part of the extended XMP packet at `$offset`. */
	private static function extended(int $offset, string $part): string {
		return self::segment(0xE1, self::EXTENDED . str_repeat('A', 32) . pack('NN', 1000, $offset) . $part);
	}

	private static function utf16(string $text): string {
		return implode('', array_map(static fn (string $letter): string => $letter . "\x00", str_split($text)));
	}

	private static function box(string $type, string $content): string {
		return pack('N', strlen($content) + 8) . $type . $content;
	}

	private function file(string $name, string $bytes, ?int $size = null, string $etag = 'e1'): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn(7);
		$file->method('getEtag')->willReturn($etag);
		$file->method('getName')->willReturn($name);
		$file->method('getSize')->willReturn($size ?? strlen($bytes));
		$file->method('fopen')->willReturnCallback(function () use ($bytes) {
			$this->opened++;
			return MemoryStream::of($bytes);
		});
		return $file;
	}

	private function history(): DigikamHistory {
		$this->caches ??= new FakeCacheFactory();
		return new DigikamHistory(new JpegXmp(), $this->caches, $this->createStub(LoggerInterface::class));
	}

	/** @return array<string, array{string, string, ?KeptReason}> */
	public static function files(): array {
		$xmp = self::segment(0xE1, self::XMP . self::VERSION);
		$png = "\x89PNG\r\n\x1A\n....iTXtXML:com.adobe.xmp\x00";
		$ftyp = self::box('ftyp', 'heic0000');
		return [
			'a JPEG with a history' => ['a.jpg', self::jpeg($xmp), KeptReason::Version],
			'the ending in capitals' => ['a.JPG', self::jpeg($xmp), KeptReason::Version],
			'a history split over the extended XMP' => ['a.jpg', self::jpeg(self::segment(0xE1, self::XMP . 'x'), self::extended(20, 'eHistory="h"'), self::extended(0, 'digiKam:Imag')), KeptReason::Version],
			'a JPEG digiKam saved that is no version' => ['a.jpg', self::jpeg(self::segment(0xE1, self::XMP . self::UNIQUE_ID)), null],
			'a JPEG without XMP' => ['a.jpg', self::jpeg(), null],
			'the word only in the picture data' => ['a.jpg', self::jpeg() . 'ImageHistory', null],
			'a JPEG cut off before its picture' => ['a.jpg', substr(self::jpeg($xmp), 0, 40), KeptReason::Unreadable],
			'a JPEG that is none' => ['a.jpg', 'no picture', KeptReason::Unreadable],
			'an empty JPEG' => ['a.jpg', '', KeptReason::Unreadable],
			'an extended part without its header' => ['a.jpg', self::jpeg(self::segment(0xE1, self::EXTENDED . 'short')), KeptReason::Unreadable],
			'a PNG with a history' => ['a.png', $png . "\x00\x00\x00\x00" . self::VERSION, KeptReason::Version],
			'a PNG without' => ['a.png', $png . "\x00\x00\x00\x00" . self::UNIQUE_ID, null],
			'a PNG with packed XMP' => ['a.png', $png . "\x01\x00\x00\x00packed", KeptReason::Unreadable],
			'a PNG with XMP in a packed text chunk' => ['a.png', "\x89PNG\r\n\x1A\n....zTXtXML:com.adobe.xmp\x00\x00packed", KeptReason::Unreadable],
			'a HEIC with packed XMP' => ['a.heic', $ftyp . self::box('meta', "application/rdf+xml\x00deflate\x00") . self::box('mdat', 'packed'), KeptReason::Unreadable],
			'a HEIC with plain XMP and no history' => ['a.heic', $ftyp . self::box('meta', "application/rdf+xml\x00" . self::box('iloc', '')) . self::box('mdat', self::UNIQUE_ID), null],
			'a HEIC with a history behind its picture' => ['a.heic', $ftyp . self::box('meta', 'application/rdf+xml') . self::box('mdat', str_repeat('p', 2_000_000) . self::VERSION), KeptReason::Version],
			'a HEIC whose items hold no XMP' => ['a.heic', $ftyp . self::box('meta', 'Exif') . self::box('mdat', 'ImageHistory'), null],
			'a history over the border of two reads' => ['a.tif', str_repeat('p', 1_048_570) . self::VERSION, KeptReason::Version],
			'a sidecar with a history' => ['a.jpg.xmp', self::VERSION, KeptReason::Version],
			'a sidecar without' => ['a.jpg.xmp', self::UNIQUE_ID, null],
			'a sidecar in UTF-16' => ['a.jpg.xmp', "\xFF\xFE" . self::utf16(self::VERSION), KeptReason::Version],
			'a UTF-16 sidecar without a byte order mark and history' => ['a.jpg.xmp', self::utf16(self::UNIQUE_ID), null],
			'a JPEG with XMP in UTF-16' => ['a.jpg', self::jpeg(self::segment(0xE1, self::XMP . self::utf16(self::VERSION))), KeptReason::Version],
			'a HEIC whose item list has a 64-bit length' => ['a.heic', $ftyp . pack('N', 1) . 'meta' . pack('J', 35) . 'application/rdf+xml' . self::box('mdat', self::VERSION), KeptReason::Version],
			'a HEIC whose item list runs to its end' => ['a.heic', $ftyp . pack('N', 0) . 'meta' . 'application/rdf+xml' . self::VERSION, KeptReason::Version],
		];
	}

	// spec: DUPLICATES-002.21, DUPLICATES-002.22
	#[DataProvider('files')]
	public function testTheHistoryMarksAVersionAndNothingElseDoes(string $name, string $bytes, ?KeptReason $expected): void {
		$this->assertSame($expected, $this->history()->fresh($this->file($name, $bytes)));
	}

	// spec: DUPLICATES-002.22
	public function testAFileReadShorterThanItsSizeIsUnreadable(): void {
		$this->assertSame(KeptReason::Unreadable, $this->history()->fresh($this->file('a.png', 'cut', size: 10)));
	}

	// spec: DUPLICATES-002.22
	public function testAFileThatCannotBeOpenedIsUnreadableAndIsAskedAgain(): void {
		$file = $this->createMock(File::class);
		$file->method('getName')->willReturn('a.jpg');
		$file->method('getId')->willReturn(7);
		$file->method('getEtag')->willReturn('e1');
		$file->expects($this->exactly(2))->method('fopen')->willReturnOnConsecutiveCalls(false, $this->throwException(new NotPermittedException()));
		$history = $this->history();

		$this->assertSame([KeptReason::Unreadable, KeptReason::Unreadable], [$history->listed($file), $history->listed($file)]);
	}

	// spec: DUPLICATES-002.21
	public function testACameraRawIsNotRead(): void {
		$this->assertNull($this->history()->fresh($this->file('a.NEF', self::VERSION)));
		$this->assertSame(0, $this->opened);
	}

	/** @return array<string, array{string, ?KeptReason}> */
	public static function answers(): array {
		return ['a version' => [self::VERSION, KeptReason::Version], 'no version' => [self::UNIQUE_ID, null]];
	}

	// spec: DUPLICATES-002.21, DUPLICATES-006.28
	#[DataProvider('answers')]
	public function testTheListingReadsAFileOncePerEtagAndTheRemovalAlways(string $bytes, ?KeptReason $expected): void {
		$file = $this->file('a.png', $bytes);

		$this->assertSame([$expected, $expected], [$this->history()->listed($file), $this->history()->listed($file)]);
		$opened = [$this->opened];
		$this->history()->listed($this->file('a.png', $bytes, etag: 'e2'));
		$opened[] = $this->opened;
		$this->assertSame($expected, $this->history()->fresh($file));
		$this->assertSame([1, 2, 3], [...$opened, $this->opened]);
	}
}
