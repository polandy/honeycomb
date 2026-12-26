<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Storage\IStorage;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Two requests' trash deletes through the server's locks in the database, as on a host without a memory cache (DELETE-001.25). */
final class TrashLockTest extends DbTestCase {
	use ProbesWriteLock;

	// The longest user id Nextcloud allows.
	private const string USER = 'uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu';
	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;

	/** @var list<int> the milliseconds of each wait, in order */
	private array $waits = [];
	/** @var list<string> the deletes that ran, in order */
	private array $ran = [];
	/** The busy timeout of the server's SQLite connection before the test, null on other engines. */
	private ?int $busyTimeout = null;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->forgetLock();
	}

	#[\Override]
	protected function tearDown(): void {
		if ($this->busyTimeout !== null) {
			$this->db->executeQuery('PRAGMA busy_timeout = ' . $this->busyTimeout)->closeCursor();
		}
		$this->forgetLock();
	}

	private function named(string $name): File {
		$file = $this->createStub(File::class);
		$file->method('getName')->willReturn($name);
		$file->method('getStorage')->willReturn($this->createStub(IStorage::class));
		return $file;
	}

	private function forgetLock(): void {
		$query = $this->db->getQueryBuilder();
		$query->delete('file_locks')->where($query->expr()->eq('key', $query->createNamedParameter(TrashNameSpacing::lockKey(self::USER))))->executeStatement();
	}

	/**
	 * A request's own locks in the server's database.
	 * @psalm-suppress UndefinedClass, InvalidReturnType, InvalidReturnStatement the server's own class, which the OCP stubs leave out
	 */
	private function locks(): ILockingProvider {
		return new \OC\Lock\DBLockingProvider($this->db, $this->time());
	}

	private function time(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_000);
		return $time;
	}

	/**
	 * A request's name spacing whose pause records each wait and then runs `$onWait` with the waits so far.
	 * @param ?\Closure(int): void $onWait
	 */
	private function request(ILockingProvider $locks, ?\Closure $onWait = null): TrashNameSpacing {
		$pause = new class($this->waits, $onWait) implements Pause {
			/** @param list<int> $waits */
			public function __construct(
				private array &$waits,
				private ?\Closure $onWait,
			) {
			}

			#[\Override]
			public function until(int $second): void {
			}

			#[\Override]
			public function forMilliseconds(int $milliseconds): void {
				$this->waits[] = $milliseconds;
				if ($this->onWait !== null) {
					($this->onWait)(count($this->waits));
				}
			}
		};
		return new TrashNameSpacing($this->time(), $pause, $locks, new FakeCacheFactory(), new LockWait($pause), $this->createStub(LoggerInterface::class));
	}

	/** @return \Closure(): string */
	private function delete(string $label): \Closure {
		return function () use ($label): string {
			$this->ran[] = $label;
			return $label;
		};
	}

	/** Makes the server's SQLite connection answer "database is locked" at once, as it does when a snapshot went stale. */
	private function failFastWhenBusy(): void {
		$this->requireSqlite();
		$this->busyTimeout = (int)$this->db->executeQuery('PRAGMA busy_timeout')->fetchOne();
		$this->db->executeQuery('PRAGMA busy_timeout = 0')->closeCursor();
	}

	// spec: DELETE-001.25
	public function testARequestWaitsWhileAnotherDeletesAFileOfTheUserAndRunsOnceItEnds(): void {
		$first = $this->locks();
		$first->acquireLock(TrashNameSpacing::lockKey(self::USER), ILockingProvider::LOCK_EXCLUSIVE);

		$result = $this->request($this->locks(), static function (int $waits) use ($first): void {
			if ($waits === 3) {
				$first->releaseLock(TrashNameSpacing::lockKey(self::USER), ILockingProvider::LOCK_EXCLUSIVE);
			}
		})->trash(self::USER, $this->named('IMG_0002.jpg'), $this->delete('second'));

		$this->assertSame('second', $result);
		$this->assertSame([50, 50, 50], $this->waits);
	}

	// spec: DELETE-001.25
	public function testARequestWhoseUserAnotherDeletesForTheWholeWaitAnswersLocked(): void {
		$this->locks()->acquireLock(TrashNameSpacing::lockKey(self::USER), ILockingProvider::LOCK_EXCLUSIVE);

		try {
			$this->request($this->locks())->trash(self::USER, $this->named('IMG_0002.jpg'), $this->delete('second'));
			$this->fail('The request did not wait for the other');
		} catch (LockedException $e) {
			$this->assertSame('"' . TrashNameSpacing::lockKey(self::USER) . '" is locked', $e->getMessage());
		}

		$this->assertSame([], $this->ran);
		$this->assertCount(self::RETRIES, $this->waits);
	}

	// spec: DELETE-001.25
	public function testADatabaseAnotherRequestWritesWhileTheLockIsTakenIsWaitedOut(): void {
		$this->failFastWhenBusy();
		$other = self::otherConnection();
		$other->exec('BEGIN IMMEDIATE');

		$result = $this->request($this->locks(), static function (int $waits) use ($other): void {
			if ($waits === 2) {
				$other->exec('COMMIT');
			}
		})->trash(self::USER, $this->named('IMG_0001.jpg'), $this->delete('first'));

		$this->assertSame('first', $result);
		$this->assertSame([50, 50], $this->waits);
		$this->assertSame('next', $this->request($this->locks())->trash(self::USER, $this->named('IMG_0002.jpg'), $this->delete('next')));
	}

	// spec: DELETE-001.25
	public function testADatabaseAnotherRequestWritesWhileTheLockIsFreedIsWaitedOutAndFreesIt(): void {
		$this->failFastWhenBusy();
		$other = self::otherConnection();

		$result = $this->request($this->locks(), static function (int $waits) use ($other): void {
			if ($waits === 2) {
				$other->exec('COMMIT');
			}
		})->trash(self::USER, $this->named('IMG_0001.jpg'), function () use ($other): string {
			$other->exec('BEGIN IMMEDIATE');
			return $this->delete('first')();
		});

		$this->assertSame('first', $result);
		$this->assertSame([50, 50], $this->waits);
		$this->assertSame('next', $this->request($this->locks())->trash(self::USER, $this->named('IMG_0002.jpg'), $this->delete('next')));
		$this->assertCount(2, $this->waits);
	}
}
