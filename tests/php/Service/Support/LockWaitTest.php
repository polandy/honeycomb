<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\DB\Exception;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class LockWaitTest extends TestCase {
	private FakeClock $clock;
	private int $calls = 0;

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
	}

	/**
	 * An action that meets a held lock `$held` times, then returns its call count.
	 * @return \Closure(): int
	 */
	private function heldFor(int $held): \Closure {
		return function () use ($held): int {
			if (++$this->calls <= $held) {
				throw new LockedException("held $this->calls");
			}
			return $this->calls;
		};
	}

	// spec: MOVE-002.14
	public function testRunsAnActionAtOnceWithoutPausingWhenNoLockIsHeld(): void {
		$this->assertSame(1, (new LockWait($this->clock))->run(1, $this->heldFor(0)));
		$this->assertSame([], $this->clock->waits);
	}

	// spec: MOVE-002.14
	public function testTriesAgainEvery50MillisecondsUntilTheLockIsFree(): void {
		$this->assertSame(4, (new LockWait($this->clock))->run(1, $this->heldFor(3)));
		$this->assertSame([50, 50, 50], $this->clock->waits);
	}

	// spec: MOVE-002.14
	public function testThrowsTheLastLockOnceTheWaitIsOver(): void {
		try {
			(new LockWait($this->clock))->run(1, $this->heldFor(100));
			$this->fail('The wait did not end');
		} catch (LockedException $e) {
			$this->assertSame('"held 21" is locked', $e->getMessage());
		}
		$this->assertSame(array_fill(0, 20, 50), $this->clock->waits);
	}

	/** @return iterable<string, array{Exception::REASON_*}> */
	public static function busyReasons(): iterable {
		yield 'busy' => [Exception::REASON_LOCK_WAIT_TIMEOUT];
		yield 'deadlock' => [Exception::REASON_DEADLOCK];
	}

	/** @param Exception::REASON_* $reason */
	// spec: DELETE-001.25, XMP-009.31
	#[DataProvider('busyReasons')]
	public function testABusyDatabaseCountsAsAHeldLock(int $reason): void {
		try {
			(new LockWait($this->clock))->lock(1, 'key', static fn () => throw BusyDatabaseLocks::error($reason));
			$this->fail('The wait did not end');
		} catch (LockedException $e) {
			$this->assertSame('"key" is locked', $e->getMessage());
		}
		$this->assertSame(array_fill(0, 20, 50), $this->clock->waits);
	}
}
