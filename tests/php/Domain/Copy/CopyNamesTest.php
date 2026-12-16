<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain\Copy;

use OCA\Honeycomb\Domain\Copy\CopyNames;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class CopyNamesTest extends TestCase {
	/** @return array<string, array{string, int, string}> */
	public static function names(): array {
		return [
			'member' => ['A.RAF', 2, 'A (2).RAF'],
			'sidecar with the extension' => ['A.RAF.xmp', 2, 'A (2).RAF.xmp'],
			'sidecar of the base name' => ['A.xmp', 3, 'A (3).xmp'],
			'upper-case sidecar' => ['A.NEF.XMP', 2, 'A (2).NEF.XMP'],
			'dots in the stem' => ['2026.12.15 trip.jpg', 10, '2026.12.15 trip (10).jpg'],
			'no extension' => ['README', 2, 'README (2)'],
			'hidden name' => ['.hidden', 2, '.hidden (2)'],
		];
	}

	// spec: MOVE-006.9
	#[DataProvider('names')]
	public function testTheSuffixGoesAfterTheStem(string $name, int $n, string $suffixed): void {
		$this->assertSame($suffixed, CopyNames::suffixed($name, $n));
	}
}
