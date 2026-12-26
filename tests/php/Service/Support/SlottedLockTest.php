<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\SlottedLock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;

final class SlottedLockTest extends TestCase {
	/** The last second of a slot. */
	private const int SLOT_END = 10 * SlottedLock::SLOT_SECONDS - 1;
	/** The most characters core's `file_locks.key` holds. */
	private const int MAX_KEY = 64;

	private FakeLocks $locks;
	private int $now = self::SLOT_END;

	#[\Override]
	protected function setUp(): void {
		$this->locks = new FakeLocks();
	}

	private function lock(): SlottedLock {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return new SlottedLock($this->locks, $time);
	}

	private function isRefused(string $name): bool {
		try {
			$this->lock()->release($this->lock()->acquire($name));
			return false;
		} catch (LockedException) {
			return true;
		}
	}

	// spec: DUPLICATES-009.15
	public function testHoldsOneNameUntilItIsReleasedAndLeavesOthersFree(): void {
		$keys = $this->lock()->acquire('a');

		$this->assertTrue($this->lock()->isHeld('a'));
		$this->assertTrue($this->isRefused('a'));
		$this->assertFalse($this->lock()->isHeld('b'));
		$this->assertFalse($this->isRefused('b'));

		$this->lock()->release($keys);

		$this->assertFalse($this->lock()->isHeld('a'));
		$this->assertSame([], $this->locks->held);
	}

	// spec: DUPLICATES-009.20
	public function testStaysHeldOverTheEndOfItsSlotAndIsForgottenOneSlotLater(): void {
		$this->lock()->acquire('a');

		$this->now += 1;
		$this->assertTrue($this->lock()->isHeld('a'));
		$this->assertTrue($this->isRefused('a'));

		$this->now += SlottedLock::SLOT_SECONDS;
		$this->assertFalse($this->lock()->isHeld('a'));
		$this->assertFalse($this->isRefused('a'));
	}

	// spec: DUPLICATES-009.20
	public function testARefusalLeavesNoHalfTakenLock(): void {
		$this->now += 1;
		$this->lock()->acquire('a');
		$held = $this->locks->held;
		$this->now -= 1;

		$this->assertTrue($this->isRefused('a'));

		$this->assertSame($held, $this->locks->held);
	}

	public function testItsKeysFitCoresColumnForTheLongestUserId(): void {
		foreach ($this->lock()->acquire(str_repeat('ü', 64)) as $key) {
			$this->assertLessThanOrEqual(self::MAX_KEY, strlen($key));
		}
	}
}
