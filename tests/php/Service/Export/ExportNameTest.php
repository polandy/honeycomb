<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Export;

use OCA\Honeycomb\Service\Export\ExportName;
use OCA\Honeycomb\Service\Export\InvalidExportNameException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ExportNameTest extends TestCase {
	/** @return array<string, array{string}> */
	public static function badNames(): array {
		return [
			'empty' => [''],
			'only the ending' => ['.jpg'],
			'blank' => ['  .jpg'],
			'without the ending' => ['IMG_1'],
			'another ending' => ['IMG_1.png'],
			'the ending in capitals' => ['IMG_1.JPG'],
			'the ending not at the end' => ["IMG_1.jpg\n"],
			'only dots' => ['...jpg'],
			'a dot at the start' => ['.IMG.jpg'],
			'a dot before the ending' => ['IMG..jpg'],
			'a space before the ending' => ['IMG .jpg'],
			'a slash' => ['a/b.jpg'],
			'a backslash' => ['a\\b.jpg'],
			'a colon' => ['a:b.jpg'],
			'a star' => ['a*b.jpg'],
			'a question mark' => ['a?b.jpg'],
			'a quote' => ['a"b.jpg'],
			'less than' => ['a<b.jpg'],
			'greater than' => ['a>b.jpg'],
			'a pipe' => ['a|b.jpg'],
			'a control character' => ["a\x07b.jpg"],
			'a delete character' => ["a\x7Fb.jpg"],
			'a null byte' => ["a\0b.jpg"],
			'251 bytes' => [str_repeat('a', 247) . '.jpg'],
			'251 bytes in fewer letters' => [str_repeat('ä', 123) . 'a.jpg'],
			'no UTF-8' => ["a\xFF.jpg"],
		];
	}

	// spec: EDIT-008.6
	#[DataProvider('badNames')]
	public function testABadNameIsRefused(string $name): void {
		$this->expectException(InvalidExportNameException::class);

		ExportName::checked($name);
	}

	// spec: EDIT-008.6
	public function testTheLongestNameAndOneWithSpacesDotsAndUmlautsAreAccepted(): void {
		foreach ([str_repeat('ä', 123) . '.jpg', ' Hafen 1.2 größer.jpg', '0.jpg'] as $name) {
			$this->assertSame($name, ExportName::checked($name));
		}
	}

	/** @return array<string, array{string, list<string>, string}> */
	public static function takenNames(): array {
		return [
			'nothing there' => ['IMG.jpg', [], 'IMG.jpg'],
			'another file' => ['IMG.jpg', ['IMG.png', 'IMG-2.jpg'], 'IMG.jpg'],
			'taken' => ['IMG.jpg', ['IMG.jpg'], 'IMG-2.jpg'],
			'-2 taken too' => ['IMG.jpg', ['IMG.jpg', 'IMG-2.jpg'], 'IMG-3.jpg'],
			'-10 after -9' => ['IMG.jpg', ['IMG.jpg', ...array_map(static fn (int $n): string => "IMG-$n.jpg", range(2, 9))], 'IMG-10.jpg'],
			'a gap' => ['IMG.jpg', ['IMG.jpg', 'IMG-3.jpg'], 'IMG-2.jpg'],
			'other case' => ['img.jpg', ['IMG.JPG'], 'img-2.jpg'],
			'other case of an umlaut' => ['Ä.jpg', ['ä.JPG'], 'Ä-2.jpg'],
			'a counter goes on' => ['IMG-4.jpg', ['IMG-4.jpg'], 'IMG-5.jpg'],
			'a counter with more digits' => ['IMG-99.jpg', ['IMG-99.jpg'], 'IMG-100.jpg'],
			'leading zeros are part of the name' => ['DSC-0412.jpg', ['DSC-0412.jpg'], 'DSC-0412-2.jpg'],
			'16 digits are part of the name' => ['A-1234567890123456.jpg', ['A-1234567890123456.jpg'], 'A-1234567890123456-2.jpg'],
			'15 digits are a counter' => ['A-123456789012345.jpg', ['A-123456789012345.jpg'], 'A-123456789012346.jpg'],
			'shortened by whole characters' => [str_repeat('ä', 123) . '.jpg', [str_repeat('ä', 123) . '.jpg'], str_repeat('ä', 122) . '-2.jpg'],
			'a longest name of single bytes' => [str_repeat('a', 246) . '.jpg', [str_repeat('a', 246) . '.jpg'], str_repeat('a', 244) . '-2.jpg'],
		];
	}

	/** @param list<string> $taken */
	// spec: EDIT-008.5
	#[DataProvider('takenNames')]
	public function testATakenNameGetsTheNextCounter(string $name, array $taken, string $free): void {
		$this->assertSame($free, ExportName::free($name, $taken, []));
	}

	/** @return array<string, array{string, list<string>, list<string>, string}> */
	public static function namesOfRaws(): array {
		return [
			'a counter beside a RAW' => ['IMG.jpg', ['IMG.jpg'], ['img-2'], 'IMG-3.jpg'],
			'past nine' => ['IMG.jpg', ['IMG.jpg'], array_map(static fn (int $n): string => "img-$n", range(2, 9)), 'IMG-10.jpg'],
			'a RAW and a file take turns' => ['IMG.jpg', ['IMG.jpg', 'IMG-3.jpg'], ['img-2', 'img-4'], 'IMG-5.jpg'],
			'other case' => ['Ä.jpg', ['Ä.jpg'], ['ä-2'], 'Ä-3.jpg'],
			'a RAW of another name' => ['IMG.jpg', ['IMG.jpg'], ['img-20'], 'IMG-2.jpg'],
		];
	}

	/**
	 * @param list<string> $taken
	 * @param list<string> $raws
	 */
	// spec: EDIT-008.18
	#[DataProvider('namesOfRaws')]
	public function testACounterNeverGivesTheNameOfARaw(string $name, array $taken, array $raws, string $free): void {
		$this->assertSame($free, ExportName::free($name, $taken, $raws));
	}
}
