<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class TrashNameSpacingTest extends TestCase {
	private FakeClock $clock;

	/** @var array<string, int> the second each trash call ran in, by its label */
	private array $ranAt = [];

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
	}

	private function spacing(?FakeLocks $locks = null): TrashNameSpacing {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		return new TrashNameSpacing($time, $this->clock, $locks ?? new FakeLocks());
	}

	/**
	 * A trash call that records its second under `$label`, takes `$seconds` and throws `$failure` if given.
	 * @return \Closure(): string
	 */
	private function trash(string $label, int $seconds = 0, ?\Throwable $failure = null): \Closure {
		return function () use ($label, $seconds, $failure): string {
			$this->ranAt[$label] = $this->clock->now;
			$this->clock->now += $seconds;
			if ($failure !== null) {
				throw $failure;
			}
			return $label;
		};
	}

	// spec: DELETE-001.13
	public function testTrashesTheNextFileOfANameOnlyInTheNextSecond(): void {
		$spacing = $this->spacing();

		$this->assertTrue($spacing->clear(['IMG_0001.JPG']));
		$this->assertSame('first', $spacing->trash('alice', 'IMG_0001.JPG', $this->trash('first')));
		$this->assertSame('other', $spacing->trash('alice', 'IMG_0002.JPG', $this->trash('other')));
		$this->assertFalse($spacing->clear(['IMG_0002.JPG', 'IMG_0001.JPG']));
		$this->assertTrue($spacing->clear(['IMG_0003.JPG']));
		$this->assertSame('second', $spacing->trash('alice', 'IMG_0001.JPG', $this->trash('second')));

		$this->assertSame(['first' => 100, 'other' => 100, 'second' => 101], $this->ranAt);
		$this->assertSame([101], $this->clock->pauses);
	}

	// spec: DELETE-001.13
	public function testADeleteThatCrossesASecondKeepsTheNameUntilTheSecondAfter(): void {
		$spacing = $this->spacing();

		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('first', seconds: 1));
		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('second'));

		$this->assertSame(['first' => 100, 'second' => 102], $this->ranAt);
		$this->assertSame([102], $this->clock->pauses);
	}

	// spec: DELETE-001.13
	public function testAFailedDeleteStillKeepsTheName(): void {
		$spacing = $this->spacing();

		$failure = null;
		try {
			$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('failed', failure: new \RuntimeException('storage')));
		} catch (\RuntimeException $e) {
			$failure = $e->getMessage();
		}

		$this->assertSame('storage', $failure);
		$this->assertFalse($spacing->clear(['IMG_0001.JPG']));
	}

	// spec: DELETE-001.13
	public function testAwaitingTheNextSecondClearsEveryName(): void {
		$spacing = $this->spacing();
		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('first'));

		$spacing->awaitNextSecond();

		$this->assertTrue($spacing->clear(['IMG_0001.JPG']));
		$this->assertSame(101, $this->clock->now);
	}

	// spec: DELETE-001.22
	public function testAnotherRequestsFileOfTheNameInTheSameSecondWaitsForTheNext(): void {
		$spacing = $this->spacing(new FakeLocks(['honeycomb/trash/alice/IMG_0001.JPG/100']));

		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));

		$this->assertSame(['mine' => 101], $this->ranAt);
		$this->assertSame([101], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testAnotherRequestsFileTrashedAcrossTheSecondBoundaryKeepsTheNextSecondToo(): void {
		$spacing = $this->spacing(new FakeLocks(['honeycomb/trash/alice/IMG_0001.JPG/101']));

		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));

		$this->assertSame(['mine' => 102], $this->ranAt);
		$this->assertSame([101, 102], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testAnotherUsersFileOfTheNameDoesNotWait(): void {
		$spacing = $this->spacing(new FakeLocks(['honeycomb/trash/bob/IMG_0001.JPG/100']));

		$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));

		$this->assertSame(['mine' => 100], $this->ranAt);
		$this->assertSame([], $this->clock->pauses);
	}
}
