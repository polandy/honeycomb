<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class TrashServiceProtectedTest extends TestCase {
	use TrashServiceFixtures;

	/** @return array<string, array{list<list<array<string, mixed>>>, ?string}> */
	public static function requests(): array {
		$raw = ['fileId' => 1, 'etag' => 'etag-1'];
		$jpeg = ['fileId' => 2, 'etag' => 'etag-2'];
		return [
			'to the trash bin' => [[[$raw, $jpeg]], null],
			'for good' => [[[[...$raw, 'permanent' => true], [...$jpeg, 'permanent' => true]]], null],
			'the rejects' => [[[$raw, $jpeg]], 'rejected'],
		];
	}

	// spec: DELETE-001.23
	/** @param list<list<array<string, mixed>>> $pictures */
	#[DataProvider('requests')]
	public function testProtectedOriginalsRefuseEveryTrashAndTouchNoFile(array $pictures, ?string $expect): void {
		$this->protectOriginals = 'yes';
		$this->flags()->rows = [1 => new FileFlag(1, Flag::Rejected, true, 100), 2 => new FileFlag(2, Flag::Rejected, true, 100)];
		$nodes = [1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3'), 2 => $this->file(2, 'IMG_0001.JPG')];

		try {
			$this->service($nodes)->trash($this->user(), $pictures, $expect);
			$this->fail('The trash went through');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->trashed);
			$this->assertSame(1, $nodes[1]->getId());
			$this->assertSame(2, $nodes[2]->getId());
			$this->assertCount(2, $this->flags()->find([1, 2]));
		}
	}

	// spec: DELETE-001.23
	public function testTheSwitchOffTrashesAsBefore(): void {
		$this->protectOriginals = 'no';

		$this->service([2 => $this->file(2, 'IMG_0001.JPG')])->trash($this->user(), [[['fileId' => 2, 'etag' => 'etag-2']]]);

		$this->assertSame([2], $this->trashed);
	}
}
