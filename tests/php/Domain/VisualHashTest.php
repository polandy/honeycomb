<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\VisualHash;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class VisualHashTest extends TestCase {
	// spec: DUPLICATES-009.12
	#[TestWith(['0000000000000000', '0000000000000000', 0])]
	#[TestWith(['0000000000000000', 'ffffffffffffffff', 64])]
	#[TestWith(['8000000000000000', '0000000000000001', 2])]
	#[TestWith(['0000000100000000', '0000000080000000', 2])]
	#[TestWith(['fedcba9876543210', 'fedcba9876543217', 3])]
	public function testIntegersDifferInTheSameBitsAsTheHashes(string $a, string $b, int $bits): void {
		$this->assertSame($bits, VisualHash::integersApart(VisualHash::toInteger($a), VisualHash::toInteger($b)));
		$this->assertSame($bits, VisualHash::bitsApart($a, $b));
	}
}
