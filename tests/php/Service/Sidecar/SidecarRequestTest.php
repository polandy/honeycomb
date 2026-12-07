<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Sidecar\ExistingSidecar;
use OCA\Honeycomb\Service\Sidecar\NewSidecar;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCA\Honeycomb\Service\Sidecar\SidecarRequest;
use OCA\Honeycomb\Service\Sidecar\SidecarRequestTooLargeException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SidecarRequestTest extends TestCase {
	private const string PACKET = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>';
	private const string PACKET_BASE64 = 'PHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyI+PHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj48L3JkZjpSREY+PC94OnhtcG1ldGE+';
	private const array EXISTING = ['fileId' => 9, 'etag' => 'etag-9', 'size' => 3, 'content' => self::PACKET_BASE64];
	private const array CREATED = ['path' => '/Photos/IMG_0001.NEF.xmp', 'content' => self::PACKET_BASE64];

	// spec: XMP-002.3, XMP-002.4
	public function testReadsExistingAndNewSidecarsWithTheirBytes(): void {
		$this->assertEquals([
			new ExistingSidecar(9, 'etag-9', 3, self::PACKET),
			new NewSidecar('/Photos/IMG_0001.NEF.xmp', self::PACKET),
			new NewSidecar('/IMG_0002.JPG.XMP', self::PACKET),
		], SidecarRequest::sidecars([self::EXISTING, self::CREATED, ['path' => '/IMG_0002.JPG.XMP', 'content' => self::PACKET_BASE64]]));
	}

	/** @return array{path: string, content: string} a new sidecar of exactly `$size` decoded bytes */
	private static function sidecarOf(int $index, int $size): array {
		return ['path' => "/a$index.jpg.xmp", 'content' => base64_encode(self::PACKET . str_repeat(' ', $size - strlen(self::PACKET)))];
	}

	/** @return list<array{path: string, content: string}> the sidecars whose decoded sizes add up to the request limit plus `$over` */
	private static function sidecarsOver(int $over): array {
		$full = intdiv(SidecarLimits::MAX_REQUEST_BYTES, SidecarLimits::MAX_BYTES) - 1;
		$sidecars = array_map(static fn (int $index): array => self::sidecarOf($index, SidecarLimits::MAX_BYTES), range(1, $full));
		$rest = SidecarLimits::MAX_BYTES + $over;
		$sidecars[] = self::sidecarOf($full + 1, $rest - 1000);
		$sidecars[] = self::sidecarOf($full + 2, 1000);
		return $sidecars;
	}

	// spec: XMP-002.19
	public function testAcceptsExactlyTheRequestLimit(): void {
		$this->assertCount(17, SidecarRequest::sidecars(self::sidecarsOver(0)));
	}

	// spec: XMP-002.19
	public function testRefusesOneByteOverTheRequestLimit(): void {
		$this->expectException(SidecarRequestTooLargeException::class);
		SidecarRequest::sidecars(self::sidecarsOver(1));
	}

	public function testAcceptsTheLimits(): void {
		$sidecars = SidecarRequest::sidecars([['path' => '/a.jpg.xmp', 'content' => base64_encode(self::PACKET . str_repeat(' ', SidecarLimits::MAX_BYTES - strlen(self::PACKET)))]]);

		$this->assertSame(SidecarLimits::MAX_BYTES, strlen($sidecars[0]->bytes));
		$this->assertCount(SidecarLimits::MAX_ITEMS, SidecarRequest::fileIds(range(1, SidecarLimits::MAX_ITEMS)));
	}

	/** @return array<string, array{array<array-key, mixed>}> */
	public static function malformedSidecars(): array {
		$created = static fn (string $path): array => [['path' => $path, 'content' => self::PACKET_BASE64]];
		return [
			'not a list' => [['a' => self::EXISTING]],
			'not an object' => [['IMG_0001.NEF.xmp']],
			'no content' => [[['fileId' => 9, 'etag' => 'etag-9', 'size' => 3]]],
			'content not base64' => [[['path' => '/a.jpg.xmp', 'content' => 'b2x*']]],
			'content over the limit' => [[['path' => '/a.jpg.xmp', 'content' => base64_encode(str_repeat('x', SidecarLimits::MAX_BYTES + 1))]]],
			'both an id and a path' => [[self::EXISTING + self::CREATED]],
			'neither an id nor a path' => [[['content' => self::PACKET_BASE64]]],
			'id zero' => [[['fileId' => 0] + self::EXISTING]],
			'id as text' => [[['fileId' => '9'] + self::EXISTING]],
			'empty etag' => [[['etag' => ''] + self::EXISTING]],
			'negative size' => [[['size' => -1] + self::EXISTING]],
			'no size' => [[['fileId' => 9, 'etag' => 'etag-9', 'content' => self::PACKET_BASE64]]],
			'path with ..' => [$created('/Photos/../IMG_0001.NEF.xmp')],
			'relative path' => [$created('Photos/IMG_0001.NEF.xmp')],
			'path not ending in .xmp' => [$created('/Photos/IMG_0001.NEF')],
			'path naming no image' => [$created('/Photos/.xmp')],
			'path with a null byte' => [$created("/Photos/IMG\0.NEF.xmp")],
			'id given twice' => [[self::EXISTING, self::EXISTING]],
			'path given twice' => [[self::CREATED, self::CREATED]],
			'too many' => [array_fill(0, SidecarLimits::MAX_ITEMS + 1, self::CREATED)],
		];
	}

	// spec: XMP-002.7
	#[DataProvider('malformedSidecars')]
	public function testRefusesAMalformedSave(array $sidecars): void {
		$this->expectException(InvalidRequestException::class);
		SidecarRequest::sidecars($sidecars);
	}

	/** @return array<string, array{string}> */
	public static function contentsOfNoPacket(): array {
		return [
			'empty' => [''],
			'an html page' => ['<html><body>' . str_repeat('Bad gateway. ', 6) . '</body></html>'],
			'a truncated packet' => [substr(self::PACKET, 0, -20)],
		];
	}

	// spec: XMP-002.14
	#[DataProvider('contentsOfNoPacket')]
	public function testRefusesContentThatIsNoPacketWithNotXmp(string $bytes): void {
		try {
			SidecarRequest::sidecars([['path' => '/a.jpg.xmp', 'content' => base64_encode($bytes)]]);
			$this->fail('The content was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::NotXmp, $e->reason);
		}
	}

	// spec: XMP-002.14
	public function testOneItemThatIsNoPacketRefusesAThousand(): void {
		$items = array_map(static fn (int $n): array => ['path' => "/IMG_$n.jpg.xmp", 'content' => base64_encode(self::PACKET)], range(1, SidecarLimits::MAX_ITEMS - 1));
		$items[] = ['path' => '/bad.jpg.xmp', 'content' => ''];

		$this->expectException(InvalidRequestException::class);
		SidecarRequest::sidecars($items);
	}

	/** @return array<string, array{array<array-key, mixed>}> */
	public static function malformedFileIds(): array {
		return [
			'not a list' => [['a' => 1]],
			'not an id' => [['9']],
			'zero' => [[0]],
			'given twice' => [[9, 9]],
			'too many' => [range(1, SidecarLimits::MAX_ITEMS + 1)],
		];
	}

	// spec: XMP-002.7
	#[DataProvider('malformedFileIds')]
	public function testRefusesAMalformedLookup(array $fileIds): void {
		$this->expectException(InvalidRequestException::class);
		SidecarRequest::fileIds($fileIds);
	}

	// spec: APP-004.10
	public function testASidecarPathFollowsTheOnePathRule(): void {
		foreach (['/a/../b.jpg.xmp', "/a\nb.jpg.xmp", '/a\\b.jpg.xmp'] as $path) {
			try {
				SidecarRequest::sidecars([['path' => $path, 'content' => self::PACKET_BASE64]]);
				$this->fail("path $path accepted");
			} catch (InvalidRequestException $e) {
				$this->assertSame(Reason::BadPath, $e->reason);
			}
		}
	}
}
