<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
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

	private function spacing(?FakeLocks $locks = null, ?FakeCacheFactory $caches = null): TrashNameSpacing {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		return new TrashNameSpacing($time, $this->clock, $locks ?? new FakeLocks(), $caches ?? new FakeCacheFactory());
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
	public function testAFileOfTheNameAnotherRequestEndedItsDeleteForInTheSameSecondWaitsForTheNext(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('first'));
		$locks->releaseAll();

		$this->spacing($locks, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('other'));

		$this->assertSame(['first' => 100, 'other' => 101], $this->ranAt);
		$this->assertSame([101], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testADeleteStalledPastTheSecondItStartedInKeepsTheSecondItEndedIn(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('stalled', seconds: 3));
		$locks->releaseAll();

		$this->spacing($locks, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('other'));

		$this->assertSame(['stalled' => 100, 'other' => 104], $this->ranAt);
		$this->assertSame([104], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testAFileOfTheNameAnotherRequestIsDeletingWaitsUntilItEnds(): void {
		$locks = new FakeLocks(['honeycomb/trash/alice/IMG_0001.JPG']);
		$clock = $this->clock;
		$pause = new class($clock, $locks) implements Pause {
			public function __construct(
				private FakeClock $clock,
				private FakeLocks $locks,
			) {
			}

			#[\Override]
			public function until(int $second): void {
				$this->clock->until($second);
				$this->locks->releaseAll();
			}

			#[\Override]
			public function forMilliseconds(int $milliseconds): void {
				$this->clock->forMilliseconds($milliseconds);
			}
		};
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $clock->now);

		(new TrashNameSpacing($time, $pause, $locks, new FakeCacheFactory()))->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));

		$this->assertSame(['mine' => 101], $this->ranAt);
		$this->assertSame([101], $clock->pauses);
	}

	// spec: DELETE-001.22
	public function testAnotherUsersFileOfTheNameDoesNotWait(): void {
		$caches = new FakeCacheFactory();
		$this->spacing(null, $caches)->trash('bob', 'IMG_0001.JPG', $this->trash('bobs'));

		$this->spacing(null, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));

		$this->assertSame(['bobs' => 100, 'mine' => 100], $this->ranAt);
		$this->assertSame([], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testTheEndOfADeleteIsKeptForAFewSecondsOnly(): void {
		$caches = new FakeCacheFactory();

		$this->spacing(null, $caches)->trash('alice', 'IMG_0001.JPG', $this->trash('first'));

		$this->assertSame([5], $caches->lifetimes);
	}

	// spec: DELETE-001.22
	public function testTheNameIsHeldWhileItsDeleteRunsAndFreeAfterAFailedOne(): void {
		$locks = new FakeLocks();
		$busy = 'honeycomb/trash/alice/IMG_0001.JPG';
		$heldDuring = null;

		try {
			$this->spacing($locks)->trash('alice', 'IMG_0001.JPG', function () use ($locks, $busy, &$heldDuring): never {
				$heldDuring = isset($locks->held[$busy]);
				throw new \RuntimeException('storage');
			});
		} catch (\RuntimeException) {
			// The failure is the point of this case.
		}

		$this->assertTrue($heldDuring);
		$this->assertArrayNotHasKey($busy, $locks->held);
	}
}
