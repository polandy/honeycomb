<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCP\DB\Exception;
use OCP\Files\NotPermittedException;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class MoveServiceLockTest extends TestCase {
	use MoveFixture;

	// The tries after the first in the 10 s wait, one every 50 ms.
	private const int RETRIES = 200;

	// spec: MOVE-002.14
	public function testAMoveWaitsWhileAnotherRequestHoldsTheFile(): void {
		$this->pair();
		$this->heldLocks[2] = 3;

		$results = $this->service()->move($this->treeUser(), self::request());

		$this->assertSame([
			[self::moved(3, '/Out/2026/X.RAF.xmp'), self::moved(1, '/Out/2026/X.RAF'), self::moved(2, '/Out/2026/X.JPG')],
			[self::moved(4, '/Out/B.JPG')],
		], self::results($results));
		$this->assertSame([50, 50, 50], $this->moveClock()->waits);
	}

	// spec: MOVE-002.14
	// spec: MOVE-002.4
	public function testALockHeldForTheWholeWaitIsReportedLoggedAndMovesThePictureBack(): void {
		$this->pair();
		$this->heldLocks[2] = self::RETRIES + 1;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('A file could not be moved', $this->callback(
			static fn (array $context): bool => $context['fileId'] === 2 && $context['result'] === 'locked' && $context['exception'] instanceof LockedException,
		));

		$results = $this->service(logger: $logger)->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([[self::failedFile(3, 'skipped'), self::failedFile(1, 'movedBack'), self::failedFile(2, 'locked')]], self::results($results));
		$this->assertSame(['/In/A.RAF', '/In/A.JPG', '/In/A.RAF.xmp'], [$this->files[1], $this->files[2], $this->files[3]]);
		$this->assertSame(array_fill(0, self::RETRIES, 50), $this->moveClock()->waits);
	}

	// spec: MOVE-002.14
	public function testAMoveBackWaitsWhileAnotherRequestHoldsTheFile(): void {
		$this->pair();
		$this->newIds[1] = 10;
		$this->heldLocks[10] = 2;
		$this->moveFailures[2] = new NotPermittedException();

		$results = $this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([[self::failedFile(3, 'skipped'), self::failedFile(1, 'movedBack'), self::failedFile(2, 'notPermitted')]], self::results($results));
		$this->assertSame('/In/A.RAF', $this->files[10]);
		$this->assertSame([50, 50], $this->moveClock()->waits);
	}

	// spec: MOVE-002.14
	public function testAReplaceWaitsWhileAnotherRequestHoldsTheReplacedFile(): void {
		$this->pair();
		$this->addFiles([9 => '/Out/B.JPG']);
		$this->heldLocks[9] = 2;
		$single = self::to(4, '/Out/B.JPG') + ['replace' => ['fileId' => 9, 'etag' => 'etag-9']];

		$results = $this->service()->move($this->treeUser(), [[$single]]);

		$this->assertSame([[self::moved(4, '/Out/B.JPG', replaced: true)]], self::results($results));
		$this->assertSame([9], $this->trashed);
		$this->assertSame([50, 50], $this->moveClock()->waits);
	}

	// spec: MOVE-002.22
	public function testALockThatFailsAtTheMoveBackLeavesTheFileMovedAndKeepsTheReport(): void {
		$this->pair();
		$this->moveFailures[2] = new NotPermittedException();
		$locks = $this->createStub(ILockingProvider::class);
		$taken = 0;
		$locks->method('acquireLock')->willReturnCallback(static function () use (&$taken): void {
			if (++$taken === 3) {
				throw BusyDatabaseLocks::error(Exception::REASON_DEADLOCK);
			}
		});
		$this->treeLocks = $locks;

		$results = $this->service()->move($this->treeUser(), [[self::to(1, '/Out/A.RAF'), self::to(2, '/Out/A.JPG')]]);

		$this->assertSame([[self::moved(1, '/Out/A.RAF'), self::failedFile(2, 'notPermitted')]], self::results($results));
		$this->assertSame(['/Out/A.RAF', '/In/A.JPG'], [$this->files[1], $this->files[2]]);
	}
}
