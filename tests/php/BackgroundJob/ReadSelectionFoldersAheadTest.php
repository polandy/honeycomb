<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\ReadSelectionFoldersAhead;
use OCA\Honeycomb\SelectionFolders\LibraryTooLargeException;
use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\SelectionFolders\ReadAheadStates;
use OCA\Honeycomb\Tests\SelectionFolders\FakeCandidateFolders;
use OCA\Honeycomb\Tests\SelectionFolders\FakePhotoReader;
use OCA\Honeycomb\Tests\SelectionFolders\FakeReadAheadStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanListing;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeUserWork;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ReadSelectionFoldersAheadTest extends TestCase {
	use FakeUserConfigValues;

	/** Copies in the candidate folder; each user reads the same ones. */
	private const int COPIES = 40;

	private FakeReadAheadStore $ahead;
	private FakeCandidateFolders $candidates;
	private int $now = 100_000;
	/** Seconds each look at the clock takes. */
	private int $tick = 0;

	#[\Override]
	protected function setUp(): void {
		$this->ahead = new FakeReadAheadStore();
		$this->candidates = new FakeCandidateFolders([100 => '/Selektion']);
	}

	/**
	 * @param list<string> $userIds the seen users
	 * @param ?\Closure(): void $firstListing called when the first user's copies are listed
	 */
	private function runCron(array $userIds, ?LoggerInterface $logger = null, ?\Closure $firstListing = null): void {
		$listing = new FakeScanListing();
		$listing->meanwhile = $firstListing;
		foreach (range(1, self::COPIES) as $id) {
			$listing->addCopy(100, $id, "/Selektion/IMG_$id.jpg", "h$id");
		}
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now += $this->tick);
		$users = $this->createStub(IUserManager::class);
		$users->method('callForSeenUsers')->willReturnCallback(function (\Closure $callback) use ($userIds): void {
			foreach ($userIds as $userId) {
				$user = $this->createStub(IUser::class);
				$user->method('getUID')->willReturn($userId);
				$callback($user);
			}
		});
		$ahead = new ReadAhead($this->candidates, $listing, new FakePhotoReader(), new FakeScanStore(), $this->ahead, new ReadAheadStates($this->userConfig()), new FakeVisualHashStore(), new FakeUserWork(), new FakeLockingProvider(), $time, $this->createStub(LoggerInterface::class));
		$job = new ReadSelectionFoldersAhead($time, $ahead, $users, $logger ?? $this->createStub(LoggerInterface::class));
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}

	/** @return array<string, int> how many files are read ahead per user */
	private function counts(): array {
		return array_map(count(...), $this->ahead->rows);
	}

	// spec: SELFOLDERS-002.31
	public function testARunReadsForEveryDueUserAndLeavesACompleteOneAlone(): void {
		$this->runCron(['anna', 'bert']);
		$this->assertSame(['anna' => self::COPIES, 'bert' => self::COPIES], $this->counts());
		$listed = $this->candidates->listed;

		$this->runCron(['anna', 'bert']);
		$this->assertSame($listed, $this->candidates->listed);
		$this->now += ReadAhead::IDLE_SECONDS;
		$this->runCron(['anna', 'bert']);
		$this->assertSame($listed + 2, $this->candidates->listed);
	}

	// spec: SELFOLDERS-002.31
	public function testARunEndsAtItsBudgetAndEveryUserGetsAShare(): void {
		$this->tick = 6;
		$started = $this->now;
		$this->runCron(['anna', 'bert']);

		$counts = $this->counts();
		$this->assertGreaterThan(1, $counts['anna']);
		$this->assertLessThan(self::COPIES, $counts['anna']);
		$this->assertGreaterThanOrEqual(1, $counts['bert']);
		$this->assertLessThanOrEqual($started + ReadSelectionFoldersAhead::BUDGET_SECONDS + 10 * $this->tick, $this->now);
	}

	// spec: SELFOLDERS-002.31
	public function testTheUserWaitingLongestIsServedFirst(): void {
		$this->userValues['anna']['selection_read_ahead'] = '{"done":1,"total":9,"complete":false,"nextAt":900}';
		$this->userValues['bert']['selection_read_ahead'] = '{"done":1,"total":9,"complete":false,"nextAt":100}';
		$this->runCron(['anna', 'bert']);

		$this->assertSame(['bert', 'anna'], array_keys($this->counts()));
	}

	// spec: SELFOLDERS-002.45
	public function testALibraryTooLargeStopsNoOtherUserAndIsNoError(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('error');
		$this->runCron(['anna', 'bert'], $logger, static fn (): never => throw new LibraryTooLargeException('too many'));

		$this->assertSame(['bert' => self::COPIES], $this->counts());
	}

	// spec: SELFOLDERS-002.31
	public function testOneUsersFailureIsLoggedAndTheNextUserIsRead(): void {
		$this->ahead->failingFor = 'anna';
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('The reading ahead for the selection folders could not go on', $this->callback(static fn (array $context): bool => $context['user'] === 'anna'));
		$this->runCron(['anna', 'bert'], $logger);

		$this->assertSame(['bert' => self::COPIES], $this->counts());
	}
}
