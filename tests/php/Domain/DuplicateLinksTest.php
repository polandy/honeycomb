<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateLinks;
use PHPUnit\Framework\TestCase;

final class DuplicateLinksTest extends TestCase {
	private const string HASH = '0123456789abcdef';
	private const int SEED = 441;
	/** The library of the performance guard: random visual hashes, each with a near copy. */
	private const int LIBRARY = 2000;
	/** The pairs the index may compare: about 2.8 per copy here, where an index of single bands compares about 27. */
	private const int MOST_COMPARED = 4 * self::LIBRARY;

	// spec: DUPLICATES-002.13
	public function testSixBitsInSixBandsStillLink(): void {
		$copies = [self::copy(1, self::HASH), self::copy(2, self::flipped(self::HASH, [0, 8, 16, 24, 32, 40]))];

		$this->assertSame([1, 2], DuplicateLinks::shortlist($copies));
		$this->assertSame([], DuplicateLinks::shortlist([$copies[0], self::copy(3, self::flipped(self::HASH, [0, 8, 16, 24, 32, 40, 48]))]));
	}

	// spec: DUPLICATES-002.13
	public function testTheShortlistIsTheOneOfComparingEveryPair(): void {
		mt_srand(self::SEED);
		$copies = [];
		for ($index = 0; $index < 300; $index++) {
			$hash = $index % 3 === 0 || $copies === [] ? self::random() : self::flipped($copies[mt_rand(0, count($copies) - 1)]->visualHash ?? self::HASH, self::bits(mt_rand(0, 9)));
			$copies[] = self::copy($index + 1, $hash, $index % 7 === 0 ? 'sha' . ($index % 5) : null);
		}

		$expected = self::everyPair($copies);
		$this->assertNotSame([], $expected);
		$this->assertEqualsCanonicalizing($expected, DuplicateLinks::shortlist($copies));
	}

	// spec: DUPLICATES-002.13
	public function testTheIndexComparesAFewPairsPerCopy(): void {
		mt_srand(self::SEED);
		$copies = [];
		for ($index = 0; $index < self::LIBRARY; $index += 2) {
			$hash = self::random();
			$copies[] = self::copy($index + 1, $hash);
			$copies[] = self::copy($index + 2, self::flipped($hash, self::bits(6)));
		}

		$this->assertCount(self::LIBRARY, DuplicateLinks::shortlist($copies));
		$this->assertLessThanOrEqual(self::MOST_COMPARED, DuplicateLinks::compared($copies));
		$this->assertGreaterThanOrEqual(self::LIBRARY / 2, DuplicateLinks::compared($copies));
	}

	public function testNoCopyOrNoHashComparesNothing(): void {
		$this->assertSame(0, DuplicateLinks::compared([]));
		$this->assertSame(0, DuplicateLinks::compared([self::copy(1, null), self::copy(2, null)]));
		$this->assertSame([], DuplicateLinks::shortlist([self::copy(1, null), self::copy(2, null)]));
	}

	/**
	 * The leads within the same-image distance of another, or of the same content hash, by comparing every pair.
	 * @param list<DuplicateCopy> $copies
	 * @return list<int>
	 */
	private static function everyPair(array $copies): array {
		$leads = [];
		foreach ($copies as $i => $a) {
			foreach (array_slice($copies, $i + 1) as $b) {
				$exact = $a->sha256 !== null && $a->sha256 === $b->sha256;
				$near = $a->visualHash !== null && $b->visualHash !== null && self::distance($a->visualHash, $b->visualHash) <= DuplicateLinks::SAME_IMAGE_BITS;
				if ($exact || $near) {
					$leads[$a->lead] = true;
					$leads[$b->lead] = true;
				}
			}
		}
		return array_keys($leads);
	}

	private static function distance(string $a, string $b): int {
		$bits = 0;
		foreach (str_split($a) as $index => $digit) {
			$bits += substr_count(decbin(hexdec($digit) ^ hexdec($b[$index])), '1');
		}
		return $bits;
	}

	private static function random(): string {
		return sprintf('%08x%08x', mt_rand(0, 0xffffffff), mt_rand(0, 0xffffffff));
	}

	/**
	 * `$count` distinct random bit positions.
	 * @return list<int>
	 */
	private static function bits(int $count): array {
		$positions = range(0, 63);
		shuffle($positions);
		return array_slice($positions, 0, $count);
	}

	/**
	 * The hash with the bits at `$positions` flipped, 0 the highest.
	 * @param list<int> $positions
	 */
	private static function flipped(string $hash, array $positions): string {
		$digits = str_split($hash);
		foreach ($positions as $position) {
			$digit = intdiv($position, 4);
			$digits[$digit] = dechex(hexdec($digits[$digit]) ^ (8 >> ($position % 4)));
		}
		return implode('', $digits);
	}

	private static function copy(int $lead, ?string $visual, ?string $sha = null): DuplicateCopy {
		return new DuplicateCopy($lead, 'A', [['fileId' => $lead, 'name' => "IMG_$lead.jpg", 'size' => 1, 'etag' => "e$lead", 'role' => 'rendered']], $sha, $visual);
	}
}
