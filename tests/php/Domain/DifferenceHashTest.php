<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\DifferenceHash;
use PHPUnit\Framework\TestCase;

final class DifferenceHashTest extends TestCase {
	/**
	 * 9 × 8 RGB pixels, each channel from `$channel(index, offset)`.
	 * @param \Closure(int, int): int $channel
	 * @return list<int>
	 */
	private static function pixels(\Closure $channel): array {
		$rgb = [];
		for ($i = 0; $i < DifferenceHash::COLUMNS * DifferenceHash::ROWS; $i++) {
			array_push($rgb, $channel($i, 0), $channel($i, 1), $channel($i, 2));
		}
		return $rgb;
	}

	// spec: SERIES-011.1
	public function testGivesTheBrowsersHashOfTheSamePixels(): void {
		$factors = [37, 91, 13];
		$rgb = self::pixels(static fn (int $i, int $c): int => ($i * $factors[$c]) % 256);

		// `differenceHash` of src/logic/visual-hash.ts over the same pixels, with alpha 255.
		$this->assertSame('262d69d396b4654b', DifferenceHash::of($rgb));
	}

	// spec: SERIES-011.1
	public function testSetsTheBitWhereAPixelIsBrighterThanItsRightNeighbour(): void {
		$rgb = self::pixels(static fn (int $i): int => $i % DifferenceHash::COLUMNS < 4 ? 200 : 10);

		$this->assertSame('1010101010101010', DifferenceHash::of($rgb));
	}

	public function testRejectsAnotherNumberOfValues(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->expectExceptionMessage('Expected 216 RGB values, got 3');

		DifferenceHash::of([1, 2, 3]);
	}
}
