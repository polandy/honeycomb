<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\SaveOrder;
use PHPUnit\Framework\TestCase;

final class SaveOrderTest extends TestCase {
	// spec: DECISIONS-001.51
	public function testOnlyAHigherNumberOfTheSamePageSupersedes(): void {
		$stored = new SaveOrder('page-a', 2, 100);

		$this->assertTrue($stored->supersedes(new SaveOrder('page-a', 1, 200)));
		$this->assertFalse($stored->supersedes(new SaveOrder('page-a', 2, 200)));
		$this->assertFalse($stored->supersedes(new SaveOrder('page-a', 3, 200)));
		$this->assertFalse($stored->supersedes(new SaveOrder('page-b', 1, 200)));
	}

	// spec: DECISIONS-001.51
	public function testReadsTheOrderOfARequestAndNoneWithoutOne(): void {
		$this->assertEquals(new SaveOrder('0123456789abcdef0123456789abcdef', 7, 100), SaveOrder::fromRequest(['session' => '0123456789abcdef0123456789abcdef', 'seq' => 7], 100));
		$this->assertNull(SaveOrder::fromRequest(null, 100));
	}
}
