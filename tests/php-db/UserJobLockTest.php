<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Support\DatabaseTransactions;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception;
use OCP\Lock\ILockingProvider;
use Psr\Log\LoggerInterface;

/** A job's lock in the server's database when its read fails on a stale SQLite snapshot (XMP-009.33). */
final class UserJobLockTest extends DbTestCase {
	use ProbesWriteLock;

	private const string KEY = 'honeycomb/job/alice';
	private const string OTHER_KEY = 'honeycomb/job/bob';

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->forgetLocks();
	}

	#[\Override]
	protected function tearDown(): void {
		while ($this->db->inTransaction()) {
			$this->db->rollBack();
		}
		$this->forgetLocks();
	}

	private function forgetLocks(): void {
		foreach ([self::KEY, self::OTHER_KEY] as $key) {
			$query = $this->db->getQueryBuilder();
			$query->delete('file_locks')->where($query->expr()->eq('key', $query->createNamedParameter($key)))->executeStatement();
		}
	}

	/**
	 * A request's own locks in the server's database.
	 * @psalm-suppress UndefinedClass, InvalidReturnType, InvalidReturnStatement the server's own class, which the OCP stubs leave out
	 */
	private function locks(): ILockingProvider {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_000);
		return new \OC\Lock\DBLockingProvider($this->db, $time);
	}

	// spec: XMP-009.33
	public function testAReadThatFailsInAStaleTransactionLeavesTheLockFree(): void {
		$this->requireSqlite();
		$clock = new FakeClock();
		$lock = new UserJobLock($this->locks(), new LockWait($clock), new DatabaseTransactions($this->db), $this->createStub(LoggerInterface::class));
		$other = self::otherConnection();

		try {
			$lock->run(self::KEY, function () use ($other): void {
				$this->db->beginTransaction();
				$this->locks()->isLocked(self::KEY, ILockingProvider::LOCK_EXCLUSIVE);
				$other->exec('BEGIN IMMEDIATE');
				$other->exec("UPDATE oc_file_locks SET ttl = ttl + 1 WHERE key = '" . self::KEY . "'");
				$other->exec('COMMIT');
				$this->locks()->acquireLock(self::OTHER_KEY, ILockingProvider::LOCK_EXCLUSIVE);
			});
			$this->fail('The write in a stale snapshot did not fail');
		} catch (Exception $e) {
			$this->assertSame(Exception::REASON_LOCK_WAIT_TIMEOUT, $e->getReason());
		}

		$this->assertSame([], $clock->waits);
		$this->assertSame('next', $lock->run(self::KEY, static fn (): string => 'next'));
		$this->assertSame([], $clock->waits);
	}
}
