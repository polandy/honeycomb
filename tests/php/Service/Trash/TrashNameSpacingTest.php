<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TrashNameSpacingTest extends TestCase {
	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;
	private FakeClock $clock;

	/** @var array<string, int> the second each trash call ran in, by its label */
	private array $ranAt = [];

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
	}

	private function spacing(?ILockingProvider $locks = null, ?FakeCacheFactory $caches = null, ?LoggerInterface $logger = null, ?Pause $pause = null): TrashNameSpacing {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		$pause ??= $this->clock;
		return new TrashNameSpacing($time, $pause, $locks ?? new FakeLocks(), $caches ?? new FakeCacheFactory(), new LockWait($pause), $logger ?? $this->createStub(LoggerInterface::class));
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

	// spec: DELETE-001.25
	public function testAnyDeleteOfTheUserAnotherRequestRunsIsWaitedOutEvery50Ms(): void {
		$locks = new FakeLocks([TrashNameSpacing::lockKey('alice')]);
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
			}

			#[\Override]
			public function forMilliseconds(int $milliseconds): void {
				$this->clock->forMilliseconds($milliseconds);
				if (count($this->clock->waits) === 3) {
					$this->locks->releaseAll();
				}
			}
		};

		$this->spacing($locks, pause: $pause)->trash('alice', 'IMG_0002.JPG', $this->trash('mine'));

		$this->assertSame(['mine' => 100], $this->ranAt);
		$this->assertSame([50, 50, 50], $clock->waits);
		$this->assertSame([], $clock->pauses);
	}

	// spec: DELETE-001.25
	public function testADeleteOfTheUserRunningForTheWholeWaitThrowsLockedAndTrashesNothing(): void {
		$spacing = $this->spacing(new FakeLocks([TrashNameSpacing::lockKey('alice')]));

		try {
			$spacing->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));
			$this->fail('The delete did not wait for the other request');
		} catch (LockedException $e) {
			$this->assertSame(sprintf('"%s" is locked', TrashNameSpacing::lockKey('alice')), $e->getMessage());
		}

		$this->assertSame([], $this->ranAt);
		$this->assertSame(array_fill(0, self::RETRIES, 50), $this->clock->waits);
		$this->assertTrue($spacing->clear(['IMG_0001.JPG']));
	}

	// spec: DELETE-001.25
	public function testAfterAWholeWaitInVainTheRequestTriesEachFileOnceWithoutWaiting(): void {
		$locks = new FakeLocks([TrashNameSpacing::lockKey('alice')]);
		$spacing = $this->spacing($locks);
		$locked = 0;
		foreach (['IMG_0001.JPG', 'IMG_0002.JPG'] as $name) {
			try {
				$spacing->trash('alice', $name, $this->trash($name));
			} catch (LockedException) {
				$locked++;
			}
		}
		$locks->releaseAll();

		$this->assertSame('IMG_0003.JPG', $spacing->trash('alice', 'IMG_0003.JPG', $this->trash('IMG_0003.JPG')));

		$this->assertSame(2, $locked);
		$this->assertSame(['IMG_0003.JPG' => 100], $this->ranAt);
		$this->assertCount(self::RETRIES, $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testABusyDatabaseWhileTakingTheLockIsWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 2);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', 'IMG_0001.JPG', $this->trash('mine')));

		$this->assertSame([50, 50], $this->clock->waits);
		$this->assertSame([], $locks->locks->held);
	}

	// spec: DELETE-001.25
	public function testADeadlockWhileTakingTheLockIsWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 1, reason: Exception::REASON_DEADLOCK);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', 'IMG_0001.JPG', $this->trash('mine')));

		$this->assertSame([50], $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testABusyDatabaseWhileFreeingTheLockIsWaitedOutAndFreesIt(): void {
		$locks = new BusyDatabaseLocks(busyReleases: 2);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', 'IMG_0001.JPG', $this->trash('mine')));

		$this->assertSame([50, 50], $this->clock->waits);
		$this->assertSame([], $locks->locks->held);
	}

	// spec: DELETE-001.25
	public function testALockTheDatabaseKeepsForTheWholeWaitIsLoggedAndTheDeleteStands(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('Could not free the trash lock of a user', $this->callback(
			static fn (array $context): bool => $context['user'] === 'alice' && $context['exception'] instanceof LockedException,
		));
		$locks = new BusyDatabaseLocks(busyReleases: self::RETRIES + 1);

		$this->assertSame('mine', $this->spacing($locks, logger: $logger)->trash('alice', 'IMG_0001.JPG', $this->trash('mine')));

		$this->assertCount(self::RETRIES, $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testAnotherDatabaseErrorIsNotWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 1, reason: Exception::REASON_CONNECTION_LOST);

		try {
			$this->spacing($locks)->trash('alice', 'IMG_0001.JPG', $this->trash('mine'));
			$this->fail('The connection loss was waited out');
		} catch (Exception $e) {
			$this->assertSame(Exception::REASON_CONNECTION_LOST, $e->getReason());
		}

		$this->assertSame([], $this->ranAt);
		$this->assertSame([], $this->clock->waits);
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

	// spec: DELETE-001.25
	public function testTheUserIsHeldWhileItsDeleteRunsAndFreeAfterAFailedOne(): void {
		$locks = new FakeLocks();
		$busy = TrashNameSpacing::lockKey('alice');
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

	// spec: DELETE-001.25
	public function testTheLockOfA64CharacterUserIdFitsCoresKeyColumnAndIsTheUsersOwn(): void {
		$keys = [];
		foreach ([str_repeat('u', 63) . 'a', str_repeat('u', 63) . 'b'] as $user) {
			$locks = new FakeLocks();
			$this->spacing($locks)->trash($user, 'IMG_0001.JPG', function () use ($locks, &$keys): void {
				$keys = [...$keys, ...array_keys($locks->held)];
			});
		}

		$this->assertCount(2, array_unique($keys));
		foreach ($keys as $key) {
			$this->assertLessThanOrEqual(64, strlen($key), $key);
		}
	}
}
