<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Support\UserLockKey;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use PHPUnit\Framework\TestCase;

final class TrashServiceLockTest extends TestCase {
	use TrashServiceFixtures;

	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;

	// spec: DELETE-001.19
	public function testATrashWaitsWhileAnotherRequestHoldsTheFile(): void {
		$nodes = [1 => $this->file(1, 'IMG_0001.JPG', heldTries: 3)];

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1)]);

		$this->assertSame([[['fileId' => 1, 'result' => 'trashed']]], self::results($results));
		$this->assertSame([1], $this->trashed);
		$this->assertSame([50, 50, 50], $this->clock()->waits);
	}

	// spec: DELETE-001.19
	public function testALockHeldForTheWholeWaitReportsLockedAndSkipsTheRest(): void {
		$nodes = [
			1 => $this->file(1, 'IMG_0001.JPG', heldTries: self::RETRIES + 1),
			2 => $this->file(2, 'IMG_0001.xmp', 'application/octet-stream'),
		];

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2)]);

		$this->assertSame([[['fileId' => 1, 'result' => 'locked'], ['fileId' => 2, 'result' => 'skipped']]], self::results($results));
		$this->assertSame([], $this->trashed);
		$this->assertSame(array_fill(0, self::RETRIES, 50), $this->clock()->waits);
	}

	// spec: DELETE-001.25
	public function testAnotherRequestDeletingForTheWholeWaitReportsLockedWithoutWaitingAgainAndTheRequestAnswers(): void {
		$nodes = [
			1 => $this->file(1, 'IMG_0001.JPG'),
			2 => $this->file(2, 'IMG_0001.xmp', 'application/octet-stream'),
			3 => $this->file(3, 'IMG_0003.JPG'),
		];
		$this->trashLocks()->held[UserLockKey::of('honeycomb/trash/', 'alice')] = true;

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2), self::picture(3)]);

		$this->assertSame([
			[['fileId' => 1, 'result' => 'locked'], ['fileId' => 2, 'result' => 'skipped']],
			[['fileId' => 3, 'result' => 'locked']],
		], self::results($results));
		$this->assertSame([], $this->trashed);
		$this->assertSame(array_fill(0, self::RETRIES, 50), $this->clock()->waits);
	}
}
