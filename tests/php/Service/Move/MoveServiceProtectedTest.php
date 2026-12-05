<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class MoveServiceProtectedTest extends TestCase {
	use MoveFixture;

	/** @return array<string, array{list<list<array<string, mixed>>>}> */
	public static function requests(): array {
		return [
			'to new folders' => [self::request()],
			'every file stays' => [[[self::to(1, '/In/A.RAF'), self::to(2, '/In/A.JPG')]]],
			'a replace for good' => [[[[...self::to(4, '/In/A.JPG'), 'replace' => ['fileId' => 2, 'etag' => 'etag-2', 'permanent' => true]]]]],
		];
	}

	// spec: MOVE-002.16
	/** @param list<list<array<string, mixed>>> $pictures */
	#[DataProvider('requests')]
	public function testProtectedOriginalsRefuseEveryMoveAndTouchNoFile(array $pictures): void {
		$this->pair();
		$this->protectOriginals = 'yes';

		try {
			$this->service()->move($this->treeUser(), $pictures);
			$this->fail('The move went through');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->log);
			$this->assertSame([], $this->trashed);
			$this->assertSame([1 => '/In/A.RAF', 2 => '/In/A.JPG', 3 => '/In/A.RAF.xmp', 4 => '/In/B.JPG'], $this->files);
		}
	}
}
