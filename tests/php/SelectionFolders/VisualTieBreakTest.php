<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\SelectionFolders\VisualTieBreak;
use PHPUnit\Framework\TestCase;

/** The visual tie-break of several EXIF candidates: the nearest within 6 bits and 3 bits clear of the next (SELFOLDERS-002.27, ADR 0117). */
final class VisualTieBreakTest extends TestCase {
	private const string COPY = '0000000000000000';

	// spec: SELFOLDERS-002.27
	public function testTheThresholdsAreTheOwnersNumbers(): void {
		$this->assertSame([1, 6, 3], [VisualTieBreak::METHOD, VisualTieBreak::MAX_DISTANCE, VisualTieBreak::MIN_GAP]);
	}

	// spec: SELFOLDERS-002.27
	public function testPicksTheNearestWhenItIsCloseAndClearOfTheNext(): void {
		$this->assertSame(20, VisualTieBreak::pick(self::COPY, [10 => '00000000000001ff', 20 => '0000000000000001']));
		$this->assertSame(10, VisualTieBreak::pick(self::COPY, [10 => '000000000000003f', 20 => '00000000000001ff', 30 => 'ffffffffffffffff']));
		$this->assertSame(10, VisualTieBreak::pick(self::COPY, [10 => self::COPY, 20 => '0000000000000007']));
	}

	// spec: SELFOLDERS-002.27
	public function testNoPickWhenTheNearestIsFarOrTheNextIsClose(): void {
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => '000000000000007f', 20 => 'ffffffffffffffff']), 'the nearest 7 bits away');
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => '0000000000000001', 20 => '0000000000000003']), 'a gap of 1');
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => '0000000000000001', 20 => '0000000000000005']), 'a gap of 1, other bits');
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => '0000000000000003', 20 => '000000000000000f']), 'a gap of 2');
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => self::COPY, 20 => self::COPY]), 'equal hashes');
	}

	// spec: SELFOLDERS-002.27
	public function testAMissingHashOrOneCandidateIsNoPick(): void {
		$this->assertNull(VisualTieBreak::pick(null, [10 => self::COPY, 20 => 'ffffffffffffffff']));
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => self::COPY, 20 => null]));
		$this->assertNull(VisualTieBreak::pick(self::COPY, [10 => self::COPY]));
		$this->assertNull(VisualTieBreak::pick(self::COPY, []));
	}

	public function testTheDistanceCountsTheBitsOfBothHalves(): void {
		$this->assertSame(0, VisualHash::bitsApart(self::COPY, self::COPY));
		$this->assertSame(64, VisualHash::bitsApart(self::COPY, 'ffffffffffffffff'));
		$this->assertSame(2, VisualHash::bitsApart('8000000000000000', '0000000000000001'));
		$this->assertSame(5, VisualHash::bitsApart('f000000100000000', '0000000000000000'));
	}
}
