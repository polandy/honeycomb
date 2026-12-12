<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Tests\Fixture;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class DifferenceHashTest extends TestCase {
	private const string VECTORS = __DIR__ . '/../../fixtures/visual-hash/dhash-vectors.json';

	/** @return array<string, array{list<int>, string}> */
	public static function vectors(): array {
		/** @var array{cases: list<array{name: string, hash: string, rgb: list<int>}>} $vectors */
		$vectors = json_decode(Fixture::read(self::VECTORS), true, 512, JSON_THROW_ON_ERROR);
		$cases = [];
		foreach ($vectors['cases'] as $case) {
			$cases[$case['name']] = [$case['rgb'], $case['hash']];
		}
		return $cases;
	}

	/**
	 * Each pixel of a 9 × 8 image as a block of `$wide` × `$high` pixels.
	 * @param list<int> $rgb
	 * @return list<int>
	 */
	private static function scaled(array $rgb, int $wide, int $high): array {
		$scaled = [];
		for ($row = 0; $row < DifferenceHash::ROWS * $high; $row++) {
			for ($column = 0; $column < DifferenceHash::COLUMNS * $wide; $column++) {
				$scaled[] = $rgb[intdiv($row, $high) * DifferenceHash::COLUMNS + intdiv($column, $wide)];
			}
		}
		return $scaled;
	}

	private static function grey(int $level): int {
		return ($level << 16) | ($level << 8) | $level;
	}

	/** @param list<int> $rgb */
	// spec: DUPLICATES-001.4, SERIES-011.1
	#[DataProvider('vectors')]
	public function testAHashSizedImageHashesAsTheBrowserDoes(array $rgb, string $hash): void {
		$this->assertSame($hash, DifferenceHash::of(DifferenceHash::COLUMNS, DifferenceHash::ROWS, $rgb));
	}

	/** @param list<int> $rgb */
	// spec: DUPLICATES-001.4
	#[DataProvider('vectors')]
	public function testALargerPreviewOfTheSamePixelsHashesTheSame(array $rgb, string $hash): void {
		$this->assertSame($hash, DifferenceHash::of(DifferenceHash::COLUMNS * 3, DifferenceHash::ROWS * 2, self::scaled($rgb, 3, 2)));
	}

	// spec: DUPLICATES-001.4
	public function testACellAveragesThePixelsItCoversByArea(): void {
		$row = [0, 96, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0];
		$rgb = [];
		for ($line = 0; $line < DifferenceHash::ROWS; $line++) {
			foreach ($row as $level) {
				$rgb[] = self::grey($level);
			}
		}

		$cells = DifferenceHash::cells(count($row), DifferenceHash::ROWS, $rgb);

		$this->assertCount(DifferenceHash::COLUMNS * DifferenceHash::ROWS, $cells);
		$this->assertEqualsWithDelta(24.0, $cells[0], 1e-9);
		$this->assertEqualsWithDelta(63.0, $cells[1], 1e-9);
		$this->assertEqualsWithDelta(24.0, $cells[DifferenceHash::COLUMNS], 1e-9);
	}

	public function testAFallingRampSetsEveryBitAndAFlatImageNone(): void {
		$ramp = [];
		$flat = [];
		for ($index = 0; $index < DifferenceHash::COLUMNS * DifferenceHash::ROWS; $index++) {
			$ramp[] = self::grey(255 - ($index % DifferenceHash::COLUMNS) * 28);
			$flat[] = self::grey(128);
		}

		$this->assertSame('ffffffffffffffff', DifferenceHash::of(DifferenceHash::COLUMNS, DifferenceHash::ROWS, $ramp));
		$this->assertSame('0000000000000000', DifferenceHash::of(DifferenceHash::COLUMNS, DifferenceHash::ROWS, $flat));
	}

	public function testPixelsThatDoNotFillTheSizeAreRejected(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->expectExceptionMessage('Expected 4 × 2 pixels, got 7');

		DifferenceHash::of(4, 2, array_fill(0, 7, 0));
	}

	public function testAnEmptyImageIsRejected(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->expectExceptionMessage('Expected 0 × 8 pixels, got 0');

		DifferenceHash::of(0, 8, []);
	}
}
