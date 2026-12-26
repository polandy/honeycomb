<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Support\SlottedLock;
use OCA\Honeycomb\Service\Support\TurnTakenException;
use OCA\Honeycomb\Service\Support\UserTurn;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

/** Each request is one `UserTurn`; they share the locks, and one runs inside the look or the pause of another. */
final class UserTurnTest extends TestCase {
	private const string TASK = 'lookalikes';
	private const string PAGE = '0123456789abcdef0123456789abcdef';
	private const string OTHER_PAGE = 'fedcba9876543210fedcba9876543210';

	private FakeLocks $locks;
	private int $now = 1_000;

	#[\Override]
	protected function setUp(): void {
		$this->locks = new FakeLocks();
	}

	/** @param ?\Closure(int): void $whilePaused what other requests do in the n-th pause of a waiting one */
	private function turn(?\Closure $whilePaused = null): UserTurn {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$pauses = 0;
		$pause = $this->createStub(Pause::class);
		$pause->method('forMilliseconds')->willReturnCallback(function () use ($whilePaused, &$pauses): void {
			$pauses++;
			if ($whilePaused !== null) {
				$whilePaused($pauses);
			}
		});
		return new UserTurn(new SlottedLock($this->locks, $time), new LockWait($pause));
	}

	/** A look-up that fails. */
	private static function failingLook(): string {
		throw new \RuntimeException('look failed');
	}

	/** Runs a look-up that answers at once and tells how it went. */
	private function outcome(string $userId, ?string $page = null): string {
		try {
			return $this->turn()->run(self::TASK, $userId, $page, static fn (): string => 'answered');
		} catch (TurnTakenException) {
			return 'busy';
		}
	}

	// spec: DUPLICATES-009.15
	public function testASecondLookUpOfTheUserIsTurnedAwayWhileOneComputes(): void {
		$second = null;

		$first = $this->turn()->run(self::TASK, 'alice', self::PAGE, function () use (&$second): string {
			$second = $this->outcome('alice', self::OTHER_PAGE);
			return 'first';
		});

		$this->assertSame(['first', 'busy'], [$first, $second]);
		$this->assertSame([], $this->locks->held);
		$this->assertSame('answered', $this->outcome('alice'));
	}

	// spec: DUPLICATES-009.15
	public function testAnotherUserIsNotAffected(): void {
		$other = null;

		$this->turn()->run(self::TASK, 'alice', self::PAGE, function () use (&$other): void {
			$other = $this->outcome('bob', self::PAGE);
		});

		$this->assertSame('answered', $other);
	}

	// spec: DUPLICATES-009.15
	public function testAnotherTaskOfTheUserIsNotAffected(): void {
		$other = null;

		$this->turn()->run(self::TASK, 'alice', null, function () use (&$other): void {
			$other = $this->turn()->run('another task', 'alice', null, static fn (): string => 'answered');
		});

		$this->assertSame('answered', $other);
	}

	// spec: DUPLICATES-009.16
	public function testTheTurnIsFreeAfterALookUpThatFailed(): void {
		$failure = null;
		try {
			$this->turn()->run(self::TASK, 'alice', self::PAGE, self::failingLook(...));
		} catch (\RuntimeException $e) {
			$failure = $e->getMessage();
		}

		$this->assertSame('look failed', $failure);
		$this->assertSame([], $this->locks->held);
		$this->assertSame('answered', $this->outcome('alice'));
	}

	// spec: DUPLICATES-009.17
	public function testAWaitingLookUpComputesOnceTheFirstEndedAndAThirdIsTurnedAwayAtOnce(): void {
		$computing = $this->hold('alice');
		$third = null;
		$waiting = $this->turn(function (int $pause) use ($computing, &$third): void {
			if ($pause === 1) {
				$pausesOfTheThird = 0;
				try {
					$this->turn(static function () use (&$pausesOfTheThird): void {
						$pausesOfTheThird++;
					})->run(self::TASK, 'alice', self::OTHER_PAGE, static fn (): string => 'answered');
				} catch (TurnTakenException) {
					$third = "busy after $pausesOfTheThird pauses";
				}
			} elseif ($pause === 3) {
				$this->locks->held = array_diff_key($this->locks->held, $computing);
			}
		});

		$answer = $waiting->run(self::TASK, 'alice', self::PAGE, static fn (): string => 'second');

		$this->assertSame(['second', 'busy after 0 pauses'], [$answer, $third]);
		$this->assertSame([], $this->locks->held);
	}

	// spec: DUPLICATES-009.18
	public function testANewerLookUpOfTheSamePageEndsTheOlderAtItsNextStep(): void {
		$steps = [];
		$newer = null;

		try {
			$this->turn()->run(self::TASK, 'alice', self::PAGE, function (\Closure $proceed) use (&$steps, &$newer): void {
				$proceed();
				$steps[] = 'before the newer one';
				$ended = null;
				$newer = $this->turn(static function () use ($proceed, &$ended): void {
					try {
						$proceed();
					} catch (TurnTakenException $e) {
						$ended = $e;
					}
				});
				try {
					$newer->run(self::TASK, 'alice', self::PAGE, static fn (): string => 'unreachable while the older one is on the stack');
				} catch (TurnTakenException) {
					$steps[] = 'the newer one waited';
				}
				throw $ended ?? new \LogicException('The older look-up was not ended');
			});
		} catch (TurnTakenException $e) {
			$steps[] = $e->getMessage();
		}

		$this->assertSame(['before the newer one', 'the newer one waited', 'A newer request of the same page waits'], $steps);
		$this->assertSame([], $this->locks->held);
	}

	// spec: DUPLICATES-009.18
	public function testAWaitingLookUpOfAnotherPageOrOfNoneLeavesTheComputingOneAlone(): void {
		$checks = [];
		foreach ([self::OTHER_PAGE, null] as $at => $page) {
			$checks[$at] = 0;
			$this->turn()->run(self::TASK, 'alice', self::PAGE, function (\Closure $proceed) use ($at, $page, &$checks): void {
				$waiting = $this->turn(static function () use ($proceed, $at, &$checks): void {
					$proceed();
					$checks[$at]++;
				});
				try {
					$waiting->run(self::TASK, 'alice', $page, static fn (): string => 'answered');
				} catch (TurnTakenException) {
					$proceed();
				}
			});
		}

		// 2 s of pauses of 50 ms, each checked without ending the computing look-up.
		$this->assertSame([40, 40], $checks);
	}

	// spec: DUPLICATES-009.20
	public function testALookUpWhoseWorkerWasKilledBlocksForMinutesNotForAnHour(): void {
		$this->hold('alice');
		$this->assertSame('busy', $this->outcome('alice', self::PAGE));

		$this->now += 2 * SlottedLock::SLOT_SECONDS;

		$this->assertSame('answered', $this->outcome('alice', self::PAGE));
	}

	/**
	 * Leaves the locks of a computing look-up of `$userId` behind, as another request holds them, and answers them.
	 * @return array<string, true>
	 */
	private function hold(string $userId): array {
		$held = [];
		$this->turn()->run(self::TASK, $userId, null, function () use (&$held): void {
			$held = $this->locks->held;
		});
		$this->locks->held = $held;
		return $held;
	}
}
