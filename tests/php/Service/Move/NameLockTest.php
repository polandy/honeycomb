<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\BusyDatabaseLocks;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\Files\AlreadyExistsException;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

/** One request at a time gives a file a name in a folder, and only a free one (ADR 0018). */
final class NameLockTest extends TestCase {
	/** @var list<string> the names the folder holds */
	private array $taken = [];
	private FakeClock $clock;

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
	}

	private function lock(ILockingProvider $locks, ?LoggerInterface $logger = null): NameLock {
		return new NameLock($locks, new LockWait($this->clock), $logger ?? new NullLogger());
	}

	private function folder(int $id = 7): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($id);
		$folder->method('nodeExists')->willReturnCallback(fn (string $name): bool => in_array($name, $this->taken, true));
		return $folder;
	}

	// spec: MOVE-002.22
	public function testAFreeNameIsTakenWhileNoOtherRequestCanAndFreeAfterwards(): void {
		$locks = new FakeLocks();
		$lock = $this->lock($locks);
		$other = $this->lock($locks);
		$tried = [];

		$placed = $lock->place($this->folder(), 'Ä.JPG', function () use ($other, &$tried): array {
			foreach (['ä.jpg' => 7, 'Ä.JPG' => 8, 'b.jpg' => 7] as $name => $folderId) {
				$tried["$folderId/$name"] = $other->isHeld($this->folder($folderId), $name);
			}
			return $tried;
		});

		$this->assertCount(3, $placed);
		$this->assertSame(['7/ä.jpg'], array_keys(array_filter($placed)), 'only the same name in the same folder is held');
		$this->assertSame([], $locks->held);
	}

	/** What the action throws, null for nothing. */
	private function thrownBy(\Closure $action): ?\Throwable {
		try {
			$action();
		} catch (\Throwable $e) {
			return $e;
		}
		return null;
	}

	/** A placing that must not happen. */
	private function unexpected(): never {
		$this->fail('A file was placed');
	}

	// spec: MOVE-002.22
	public function testATakenNameIsRefusedBeforeAnythingIsPlacedAndTheLockGoes(): void {
		$locks = new FakeLocks();
		$this->taken = ['A.JPG'];

		$thrown = $this->thrownBy(fn () => $this->lock($locks)->place($this->folder(), 'A.JPG', $this->unexpected(...)));

		$this->assertInstanceOf(AlreadyExistsException::class, $thrown);
		$this->assertSame('A.JPG', $thrown->getMessage());
		$this->assertSame([], $locks->held);
	}

	// spec: MOVE-002.22
	public function testATryAfterAHeldFileLooksAtTheNameAgain(): void {
		$tries = 0;

		$thrown = $this->thrownBy(function () use (&$tries): void {
			$this->lock(new FakeLocks())->place($this->folder(), 'A.JPG', function () use (&$tries): never {
				$tries++;
				$this->taken = ['A.JPG'];
				throw new LockedException('source');
			});
		});

		$this->assertInstanceOf(AlreadyExistsException::class, $thrown);
		$this->assertSame([1, [50]], [$tries, $this->clock->waits]);
	}

	// spec: MOVE-002.22
	public function testANameAnotherRequestHoldsIsWaitedForAndRefusedAfterTenSeconds(): void {
		$locks = new FakeLocks();
		$this->lock($locks)->hold($this->folder(), 'A.JPG');

		$thrown = $this->thrownBy(fn () => $this->lock($locks)->place($this->folder(), 'a.jpg', $this->unexpected(...)));

		$this->assertInstanceOf(LockedException::class, $thrown);
		$this->assertSame(10_000, array_sum($this->clock->waits));
		$this->assertCount(1, $locks->held, 'the other request keeps its lock');
	}

	public function testAFailedPlacingFreesTheName(): void {
		$locks = new FakeLocks();
		$full = new GenericFileException('disk full');

		$thrown = $this->thrownBy(fn () => $this->lock($locks)->place($this->folder(), 'A.JPG', static fn (): never => throw $full));

		$this->assertSame($full, $thrown);
		$this->assertSame([], $locks->held);
	}

	public function testALockThatCannotBeFreedIsLoggedAndThePlacedFileCounts(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('Could not free the lock of a file name');

		$placed = $this->lock(new BusyDatabaseLocks(busyReleases: 1), $logger)->place($this->folder(), 'A.JPG', static fn (): string => strrev('ko'));

		$this->assertSame('ok', $placed);
	}

	public function testTheKeyFitsCoresColumnForTheLongestName(): void {
		$locks = new FakeLocks();

		$this->lock($locks)->hold($this->folder(PHP_INT_MAX), str_repeat('ä', 127));

		$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, strlen((string)array_key_first($locks->held)));
	}
}
