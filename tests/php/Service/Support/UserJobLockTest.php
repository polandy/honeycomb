<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCP\DB\Exception;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class UserJobLockTest extends TestCase {
	private const string KEY = 'honeycomb/job/alice';
	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;

	private FakeClock $clock;
	private FakeLocks $locks;
	private FakeTransactions $transactions;
	/** @var list<bool> whether the lock was held at each rollback */
	private array $heldAtRollback = [];
	/** @var list<array{string, array<array-key, mixed>}> the errors logged */
	private array $errors = [];

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
		$this->locks = new FakeLocks();
		$this->transactions = new FakeTransactions(onRollBack: function (): void {
			$this->heldAtRollback[] = isset($this->locks->held[self::KEY]);
		});
	}

	private function lock(?ILockingProvider $provider = null): UserJobLock {
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('error')->willReturnCallback(function (string|\Stringable $message, array $context = []): void {
			$this->errors[] = [(string)$message, $context];
		});
		return new UserJobLock($provider ?? $this->locks, new LockWait($this->clock), $this->transactions, $logger);
	}

	/**
	 * A read that opens so many transactions, then fails without ending them.
	 * @return \Closure(): void
	 */
	private function failingInTransactions(int $open): \Closure {
		return function () use ($open): void {
			$this->transactions->open = $open;
			throw new \RuntimeException('the read failed');
		};
	}

	// spec: XMP-009.31
	public function testRunsTheActionUnderTheLockAndFreesIt(): void {
		$held = $this->lock()->run(self::KEY, fn (): array => $this->locks->held);

		$this->assertSame([self::KEY => true], $held);
		$this->assertSame([], $this->locks->held);
		$this->assertSame([], $this->clock->waits);
	}

	// spec: XMP-009.31
	public function testABusyDatabaseIsWaitedOutWhileTheLockIsTaken(): void {
		$this->assertSame('read', $this->lock(new BusyDatabaseLocks($this->locks, busyAcquires: 2))->run(self::KEY, static fn (): string => 'read'));

		$this->assertSame([50, 50], $this->clock->waits);
		$this->assertSame([], $this->locks->held);
	}

	// spec: XMP-009.31
	public function testABusyDatabaseIsWaitedOutWhileTheLockIsFreed(): void {
		$this->assertSame('read', $this->lock(new BusyDatabaseLocks($this->locks, busyReleases: 3))->run(self::KEY, static fn (): string => 'read'));

		$this->assertSame([50, 50, 50], $this->clock->waits);
		$this->assertSame([], $this->locks->held);
		$this->assertSame([], $this->errors);
	}

	// spec: XMP-009.31
	public function testALockTheDatabaseWouldNotFreeIsLoggedAndTheResultStands(): void {
		$this->assertSame('read', $this->lock(new BusyDatabaseLocks($this->locks, busyReleases: self::RETRIES + 1))->run(self::KEY, static fn (): string => 'read'));

		$this->assertCount(self::RETRIES, $this->clock->waits);
		$this->assertSame('Could not free the job lock of a user', $this->errors[0][0]);
		$this->assertSame(self::KEY, $this->errors[0][1]['key']);
		$this->assertInstanceOf(LockedException::class, $this->errors[0][1]['exception']);
	}

	// spec: XMP-009.31
	public function testAnotherDatabaseErrorIsNotWaitedOut(): void {
		$locks = new BusyDatabaseLocks($this->locks, busyReleases: 1, reason: Exception::REASON_SYNTAX_ERROR);
		try {
			$this->lock($locks)->run(self::KEY, static fn (): string => 'read');
			$this->fail('The error was swallowed');
		} catch (Exception $e) {
			$this->assertSame(Exception::REASON_SYNTAX_ERROR, $e->getReason());
		}
		$this->assertSame([], $this->clock->waits);
	}

	// spec: XMP-009.31
	public function testTheTransactionsAFailedActionLeftOpenAreRolledBackBeforeTheLockIsFreed(): void {
		try {
			$this->lock()->run(self::KEY, $this->failingInTransactions(2));
			$this->fail('The failure was swallowed');
		} catch (\RuntimeException $e) {
			$this->assertSame('the read failed', $e->getMessage());
		}
		$this->assertSame([true, true], $this->heldAtRollback);
		$this->assertSame([], $this->locks->held);
	}

	// spec: XMP-009.31
	public function testATransactionOfTheCallerIsLeftAlone(): void {
		$this->transactions->open = 1;

		$this->assertSame('read', $this->lock()->run(self::KEY, static fn (): string => 'read'));

		$this->assertSame([], $this->heldAtRollback);
	}
}
