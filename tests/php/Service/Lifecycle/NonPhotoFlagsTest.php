<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Lifecycle;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Lifecycle\NonPhotoFlags;
use OCA\Honeycomb\Tests\Service\FakeExistingFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use PHPUnit\Framework\TestCase;

final class NonPhotoFlagsTest extends TestCase {
	private FakeFlagStore $store;
	private FakeExistingFiles $files;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFlagStore();
		$this->files = new FakeExistingFiles();
		foreach (range(1, 2_500) as $fileId) {
			$this->store->rows[$fileId] = new FileFlag($fileId, Flag::Picked, false, 100);
		}
		$this->files->nonPhotos = [1, 1_500, 2_500];
	}

	// spec: DECISIONS-001.50
	public function testCountsWithoutRemovingOnADryRun(): void {
		$this->assertSame(3, (new NonPhotoFlags($this->store, $this->files))->remove(true));
		$this->assertCount(2_500, $this->store->rows);
	}

	// spec: DECISIONS-001.50
	public function testRemovesTheRowsOfFilesThatAreNoPhotoAcrossChunksOnce(): void {
		$nonPhotos = new NonPhotoFlags($this->store, $this->files);

		$this->assertSame(3, $nonPhotos->remove(false));
		$this->assertCount(2_497, $this->store->rows);
		$this->assertArrayNotHasKey(1_500, $this->store->rows);
		$this->assertSame(0, $nonPhotos->remove(false));
	}
}
