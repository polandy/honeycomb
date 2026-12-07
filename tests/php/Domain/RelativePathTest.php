<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class RelativePathTest extends TestCase {
	/** @return array<string, array{mixed, string}> the request value and the path without its leading slash */
	public static function accepted(): array {
		return [
			'one segment' => ['a.jpg', 'a.jpg'],
			'a leading slash' => ['/Photos/a.jpg', 'Photos/a.jpg'],
			'unicode' => ['/Ferien/Küste 日本/ä.jpg', 'Ferien/Küste 日本/ä.jpg'],
			'spaces' => ['/My Trip/a b.jpg', 'My Trip/a b.jpg'],
			'dots inside' => ['/a..b/c.d', 'a..b/c.d'],
			'a trailing dot' => ['/a./b.', 'a./b.'],
			'an encoded dot-dot is a name' => ['/%2e%2e/x', '%2e%2e/x'],
			'a 250-byte segment' => ['/' . str_repeat('a', 250), str_repeat('a', 250)],
			'multi-byte segment at 250 bytes' => ['/' . str_repeat('ä', 125), str_repeat('ä', 125)],
		];
	}

	// spec: APP-004.10
	#[DataProvider('accepted')]
	public function testAcceptsAWellFormedPath(mixed $value, string $relative): void {
		$path = RelativePath::fromRequest($value);

		$this->assertSame($relative, $path->value);
		$this->assertSame('/' . $relative, $path->absolute());
	}

	/** @return array<string, array{mixed}> */
	public static function refused(): array {
		return [
			'not a string' => [['a']],
			'null' => [null],
			'an int' => [7],
			'empty' => [''],
			'only a slash' => ['/'],
			'two leading slashes' => ['//a'],
			'a trailing slash' => ['/a/'],
			'an empty segment' => ['/a//b'],
			'a dot segment' => ['/a/./b'],
			'a dot-dot segment' => ['/a/../b'],
			'a leading dot-dot' => ['../b'],
			'a trailing dot-dot' => ['/a/..'],
			'a backslash' => ['/a\\b'],
			'a NUL' => ["/a\0b"],
			'a newline' => ["/a\nb"],
			'a tab' => ["/a\tb"],
			'DEL' => ["/a\x7Fb"],
			'invalid UTF-8' => ["/a\xC3\x28"],
			'a 251-byte segment' => ['/' . str_repeat('a', 251)],
			'a multi-byte segment over 250 bytes' => ['/' . str_repeat('ä', 126)],
			'a path over 4,000 bytes' => ['/' . implode('/', array_fill(0, 801, 'abcd'))],
		];
	}

	// spec: APP-004.10
	#[DataProvider('refused')]
	public function testRefusesAMalformedPathAsBadPath(mixed $value): void {
		try {
			RelativePath::fromRequest($value);
			$this->fail('the path was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::BadPath, $e->reason);
		}
	}

	// spec: APP-004.10
	public function testAPathOfExactly4000BytesIsAccepted(): void {
		$value = '/' . implode('/', array_fill(0, 800, 'abcd'));

		$this->assertSame(4_000, strlen($value));
		$this->assertSame(substr($value, 1), RelativePath::fromRequest($value)->value);
	}

	// spec: APP-004.10
	public function testAnAbsolutePathNeedsItsLeadingSlash(): void {
		$this->assertSame('a/b', RelativePath::fromAbsoluteRequest('/a/b')->value);
		$this->expectException(InvalidRequestException::class);
		RelativePath::fromAbsoluteRequest('a/b');
	}

	// spec: APP-004.10
	public function testAFolderMayBeTheRoot(): void {
		$this->assertSame('', RelativePath::fromFolderRequest('/')->value);
		$this->assertSame('', RelativePath::fromFolderRequest('')->value);
		$this->assertSame('/', RelativePath::fromFolderRequest('')->absolute());
		$this->assertSame('a', RelativePath::fromFolderRequest('/a')->value);
		$this->expectException(InvalidRequestException::class);
		RelativePath::fromFolderRequest('/a/../b');
	}

	/** @return array<string, array{mixed}> */
	public static function badSegments(): array {
		return [
			'not a string' => [3],
			'empty' => [''],
			'a dot' => ['.'],
			'a dot-dot' => ['..'],
			'a slash' => ['a/b'],
			'a backslash' => ['a\\b'],
			'a NUL' => ["a\0"],
			'a control character' => ["a\x1F"],
			'invalid UTF-8' => ["\xFF"],
			'251 bytes' => [str_repeat('a', 251)],
		];
	}

	// spec: APP-004.10
	#[DataProvider('badSegments')]
	public function testRefusesABadSegment(mixed $value): void {
		try {
			RelativePath::segment($value);
			$this->fail('the segment was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::BadPath, $e->reason);
		}
	}

	// spec: APP-004.10
	public function testAcceptsASegmentWithDotsAndSpaces(): void {
		$this->assertSame('01 a..b.', RelativePath::segment('01 a..b.'));
		$this->assertSame(str_repeat('a', 250), RelativePath::segment(str_repeat('a', 250)));
	}
}
