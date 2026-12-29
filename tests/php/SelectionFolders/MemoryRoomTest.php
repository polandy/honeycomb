<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\MemoryRoom;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** How much memory is left for a photo (SELFOLDERS-002.46). */
final class MemoryRoomTest extends TestCase {
	// spec: SELFOLDERS-002.46
	public function testTheRoomIsTheLimitWithoutWhatIsUsedAndTheReserve(): void {
		$free = 50_000_000;
		$room = (new MemoryRoom(10_000_000, memory_get_usage() + $free))->bytes();

		$this->assertEqualsWithDelta($free - 10_000_000, $room, 1_000_000);
	}

	/** @return array<string, array{string, int}> */
	public static function limits(): array {
		return ['none' => ['-1', PHP_INT_MAX], 'megabytes' => ['512M', 536_870_912], 'bytes' => ['300000000', 300_000_000]];
	}

	// spec: SELFOLDERS-002.46
	#[DataProvider('limits')]
	public function testTheLimitIsReadAsPhpWritesIt(string $setting, int $bytes): void {
		$this->assertSame($bytes, MemoryRoom::limit($setting));
	}
}
