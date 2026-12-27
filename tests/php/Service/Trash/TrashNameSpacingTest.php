<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception;
use OCP\Files\File;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use OCP\IUser;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TrashNameSpacingTest extends TestCase {
	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;
	private const string LOCK_PREFIX = 'honeycomb/trash/';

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

	private static function lockOf(string $user): string {
		return UserLockKey::of(self::LOCK_PREFIX, $user);
	}

	/** A file of this name in `$owner`'s files; `$teamStorage` is the numeric storage id of a Team folder it lies in. */
	private function node(string $name, ?string $owner = null, ?int $teamStorage = null): File {
		$storage = $this->createStub(IStorage::class);
		$storage->method('instanceOfStorage')->willReturnCallback(static fn (string $class): bool => $teamStorage !== null && $class === 'OCA\GroupFolders\Mount\GroupFolderStorage');
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getNumericStorageId')->willReturn($teamStorage ?? 0);
		$node = $this->createStub(File::class);
		$node->method('getName')->willReturn($name);
		$node->method('getStorage')->willReturn($storage);
		$node->method('getMountPoint')->willReturn($mount);
		if ($owner !== null) {
			$user = $this->createStub(IUser::class);
			$user->method('getUID')->willReturn($owner);
			$node->method('getOwner')->willReturn($user);
		}
		return $node;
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
		$this->assertSame('first', $spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('first')));
		$this->assertSame('other', $spacing->trash('alice', $this->node('IMG_0002.JPG'), $this->trash('other')));
		$this->assertFalse($spacing->clear(['IMG_0002.JPG', 'IMG_0001.JPG']));
		$this->assertTrue($spacing->clear(['IMG_0003.JPG']));
		$this->assertSame('second', $spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('second')));

		$this->assertSame(['first' => 100, 'other' => 100, 'second' => 101], $this->ranAt);
		$this->assertSame([101], $this->clock->pauses);
	}

	// spec: DELETE-001.13
	public function testADeleteThatCrossesASecondKeepsTheNameUntilTheSecondAfter(): void {
		$spacing = $this->spacing();

		$spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('first', seconds: 1));
		$spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('second'));

		$this->assertSame(['first' => 100, 'second' => 102], $this->ranAt);
		$this->assertSame([102], $this->clock->pauses);
	}

	// spec: DELETE-001.13
	public function testAFailedDeleteStillKeepsTheName(): void {
		$spacing = $this->spacing();

		$failure = null;
		try {
			$spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('failed', failure: new \RuntimeException('storage')));
		} catch (\RuntimeException $e) {
			$failure = $e->getMessage();
		}

		$this->assertSame('storage', $failure);
		$this->assertFalse($spacing->clear(['IMG_0001.JPG']));
	}

	// spec: DELETE-001.13
	public function testAwaitingTheNextSecondClearsEveryName(): void {
		$spacing = $this->spacing();
		$spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('first'));

		$spacing->awaitNextSecond();

		$this->assertTrue($spacing->clear(['IMG_0001.JPG']));
		$this->assertSame(101, $this->clock->now);
	}

	// spec: DELETE-001.22
	public function testAFileOfTheNameAnotherRequestEndedItsDeleteForInTheSameSecondWaitsForTheNext(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('first'));
		$locks->releaseAll();

		$this->spacing($locks, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('other'));

		$this->assertSame(['first' => 100, 'other' => 101], $this->ranAt);
		$this->assertSame([101], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testADeleteStalledPastTheSecondItStartedInKeepsTheSecondItEndedIn(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('stalled', seconds: 3));
		$locks->releaseAll();

		$this->spacing($locks, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('other'));

		$this->assertSame(['stalled' => 100, 'other' => 104], $this->ranAt);
		$this->assertSame([104], $this->clock->pauses);
	}

	// spec: DELETE-001.25
	public function testAnyDeleteOfTheUserAnotherRequestRunsIsWaitedOutEvery50Ms(): void {
		$locks = new FakeLocks([self::lockOf('alice')]);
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

		$this->spacing($locks, pause: $pause)->trash('alice', $this->node('IMG_0002.JPG'), $this->trash('mine'));

		$this->assertSame(['mine' => 100], $this->ranAt);
		$this->assertSame([50, 50, 50], $clock->waits);
		$this->assertSame([], $clock->pauses);
	}

	// spec: DELETE-001.25
	public function testADeleteOfTheUserRunningForTheWholeWaitThrowsLockedAndTrashesNothing(): void {
		$spacing = $this->spacing(new FakeLocks([self::lockOf('alice')]));

		try {
			$spacing->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine'));
			$this->fail('The delete did not wait for the other request');
		} catch (LockedException $e) {
			$this->assertSame('"' . self::lockOf('alice') . '" is locked', $e->getMessage());
		}

		$this->assertSame([], $this->ranAt);
		$this->assertSame(array_fill(0, self::RETRIES, 50), $this->clock->waits);
		$this->assertTrue($spacing->clear(['IMG_0001.JPG']));
	}

	// spec: DELETE-001.25
	public function testAfterAWholeWaitInVainTheRequestTriesEachFileOnceWithoutWaiting(): void {
		$locks = new FakeLocks([self::lockOf('alice')]);
		$spacing = $this->spacing($locks);
		$locked = 0;
		foreach (['IMG_0001.JPG', 'IMG_0002.JPG'] as $name) {
			try {
				$spacing->trash('alice', $this->node($name), $this->trash($name));
			} catch (LockedException) {
				$locked++;
			}
		}
		$locks->releaseAll();

		$this->assertSame('IMG_0003.JPG', $spacing->trash('alice', $this->node('IMG_0003.JPG'), $this->trash('IMG_0003.JPG')));

		$this->assertSame(2, $locked);
		$this->assertSame(['IMG_0003.JPG' => 100], $this->ranAt);
		$this->assertCount(self::RETRIES, $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testABusyDatabaseWhileTakingTheLockIsWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 2);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine')));

		$this->assertSame([50, 50], $this->clock->waits);
		$this->assertSame([], $locks->locks->held);
	}

	// spec: DELETE-001.25
	public function testADeadlockWhileTakingTheLockIsWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 1, reason: Exception::REASON_DEADLOCK);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine')));

		$this->assertSame([50], $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testABusyDatabaseWhileFreeingTheLockIsWaitedOutAndFreesIt(): void {
		$locks = new BusyDatabaseLocks(busyReleases: 2);

		$this->assertSame('mine', $this->spacing($locks)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine')));

		$this->assertSame([50, 50], $this->clock->waits);
		$this->assertSame([], $locks->locks->held);
	}

	// spec: DELETE-001.25
	public function testALockTheDatabaseKeepsForTheWholeWaitIsLoggedAndTheDeleteStands(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('Could not free the lock of a trash bin', $this->callback(
			static fn (array $context): bool => $context['lock'] === self::lockOf('alice') && $context['exception'] instanceof LockedException,
		));
		$locks = new BusyDatabaseLocks(busyReleases: self::RETRIES + 1);

		$this->assertSame('mine', $this->spacing($locks, logger: $logger)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine')));

		$this->assertCount(self::RETRIES, $this->clock->waits);
	}

	// spec: DELETE-001.25
	public function testAnotherDatabaseErrorIsNotWaitedOut(): void {
		$locks = new BusyDatabaseLocks(busyAcquires: 1, reason: Exception::REASON_CONNECTION_LOST);

		try {
			$this->spacing($locks)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine'));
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
		$this->spacing(null, $caches)->trash('bob', $this->node('IMG_0001.JPG'), $this->trash('bobs'));

		$this->spacing(null, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('mine'));

		$this->assertSame(['bobs' => 100, 'mine' => 100], $this->ranAt);
		$this->assertSame([], $this->clock->pauses);
	}

	// spec: DELETE-001.22
	public function testTheEndOfADeleteIsKeptForAFewSecondsOnly(): void {
		$caches = new FakeCacheFactory();

		$this->spacing(null, $caches)->trash('alice', $this->node('IMG_0001.JPG'), $this->trash('first'));

		$this->assertSame([5], $caches->lifetimes);
	}

	// spec: DELETE-001.25
	public function testTheUserIsHeldWhileItsDeleteRunsAndFreeAfterAFailedOne(): void {
		$locks = new FakeLocks();
		$busy = self::lockOf('alice');
		$heldDuring = null;

		try {
			$this->spacing($locks)->trash('alice', $this->node('IMG_0001.JPG'), function () use ($locks, $busy, &$heldDuring): never {
				$heldDuring = isset($locks->held[$busy]);
				throw new \RuntimeException('storage');
			});
		} catch (\RuntimeException) {
			// The failure is the point of this case.
		}

		$this->assertTrue($heldDuring);
		$this->assertArrayNotHasKey($busy, $locks->held);
	}

	// spec: DELETE-001.22
	public function testAShareRecipientsDeleteAndItsOwnersOfOneNameRunInDifferentSeconds(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('bob', $this->node('IMG_0001.JPG', owner: 'alice'), $this->trash('recipient'));

		$this->spacing($locks, $caches)->trash('alice', $this->node('IMG_0001.JPG', owner: 'alice'), $this->trash('owner'));

		$this->assertSame(['recipient' => 100, 'owner' => 101], $this->ranAt);
	}

	// spec: DELETE-001.22
	public function testAShareRecipientsOwnTrashBinIsKeptApartToo(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('bob', $this->node('IMG_0001.JPG', owner: 'alice'), $this->trash('shared'));

		$this->spacing($locks, $caches)->trash('bob', $this->node('IMG_0001.JPG', owner: 'bob'), $this->trash('own'));

		$this->assertSame(['shared' => 100, 'own' => 101], $this->ranAt);
	}

	// spec: DELETE-001.25
	public function testAShareRecipientsDeleteHoldsBothTrashBinsAndFreesThem(): void {
		$locks = new FakeLocks();
		$held = [];

		$this->spacing($locks)->trash('bob', $this->node('IMG_0001.JPG', owner: 'alice'), static function () use ($locks, &$held): void {
			$held = array_keys($locks->held);
		});

		$this->assertEqualsCanonicalizing([self::lockOf('alice'), self::lockOf('bob')], $held);
		$this->assertSame([], $locks->held);
	}

	// spec: DELETE-001.25
	public function testATrashBinHeldForTheWholeWaitFreesTheOther(): void {
		foreach (['alice', 'bob'] as $busy) {
			$locks = new FakeLocks([self::lockOf($busy)]);

			try {
				$this->spacing($locks)->trash('bob', $this->node('IMG_0001.JPG', owner: 'alice'), $this->trash('mine'));
				$this->fail('The delete did not wait for the other request');
			} catch (LockedException $e) {
				$this->assertSame('"' . self::lockOf($busy) . '" is locked', $e->getMessage());
			}
			$this->assertSame([self::lockOf($busy)], array_keys($locks->held));
		}
		$this->assertSame([], $this->ranAt);
	}

	// spec: DELETE-001.22
	public function testTwoMembersOfATeamFolderTrashOneNameInDifferentSeconds(): void {
		$locks = new FakeLocks();
		$caches = new FakeCacheFactory();
		$this->spacing($locks, $caches)->trash('alice', $this->node('DCIM', owner: 'alice', teamStorage: 7), $this->trash('alices'));

		$this->spacing($locks, $caches)->trash('bob', $this->node('DCIM', owner: 'bob', teamStorage: 7), $this->trash('bobs'));

		$this->assertSame(['alices' => 100, 'bobs' => 101], $this->ranAt);
	}

	// spec: DELETE-001.25
	public function testAFileWhoseOwnerCannotBeReadIsKeptApartForTheUser(): void {
		$node = $this->createStub(File::class);
		$node->method('getName')->willReturn('IMG_0001.JPG');
		$node->method('getStorage')->willReturn($this->createStub(IStorage::class));
		$node->method('getOwner')->willThrowException(new NotFoundException());
		$locks = new FakeLocks();
		$held = [];

		$this->spacing($locks)->trash('alice', $node, static function () use ($locks, &$held): void {
			$held = array_keys($locks->held);
		});

		$this->assertSame([self::lockOf('alice')], $held);
	}

	// spec: DELETE-001.25
	public function testTheLockOfTheLongestUserIdFitsCoresLockTable(): void {
		$locks = new FakeLocks();
		$longest = 0;

		$this->spacing($locks)->trash(str_repeat('u', 64), $this->node('IMG_0001.JPG'), static function () use ($locks, &$longest): void {
			$longest = max(0, ...array_map(strlen(...), array_keys($locks->held)));
		});

		$this->assertLessThanOrEqual(64, $longest);
		$this->assertGreaterThan(0, $longest);
	}
}
