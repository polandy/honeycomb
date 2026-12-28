<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStart;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\ServerRuns;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\SelectionFolders\WorkingRuns;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyJobStore;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\Trash\FakeOrphanedTrashJobs;
use OCA\Honeycomb\Tests\Service\Trash\FakeRejectsTrashRuns;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Lock\ILockingProvider;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** What the reading ahead gives way to (SELFOLDERS-002.31). */
final class WorkingRunsTest extends TestCase {
	private FakeScanStore $scans;
	private FakeCopyJobStore $copies;
	private FakeRejectsTrashRuns $rejects;
	private FakeOrphanedTrashJobs $orphans;
	private FakeLockingProvider $locks;
	private FakeServerRunStore $runs;
	private int $now = 1_000;

	#[\Override]
	protected function setUp(): void {
		$this->scans = new FakeScanStore();
		$this->copies = new FakeCopyJobStore();
		$this->runs = new FakeServerRunStore();
		$this->rejects = new FakeRejectsTrashRuns();
		$this->orphans = new FakeOrphanedTrashJobs();
		$this->locks = new FakeLockingProvider(-1);
	}

	private function isWorking(string $userId = 'anna'): bool {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return (new WorkingRuns($this->scans, $this->copies, $this->rejects, $this->orphans, $this->locks, $time, new ServerRuns($this->runs, new UserJobLock(new FakeLocks(), new LockWait(new FakeClock()), new FakeTransactions(), new NullLogger()), $time, $this->createStub(ISecureRandom::class), new NullLogger())))->isWorking($userId);
	}

	// spec: SELFOLDERS-002.31
	public function testNothingWorksForAUserWithoutRuns(): void {
		$this->assertFalse($this->isWorking());
	}

	// spec: SELFOLDERS-002.31
	public function testAScanWorksFromItsStartUntilItEndsStopsOrIsLeftAlone(): void {
		$this->scans->startScan('anna', 'scan1', [100 => '/Selektion'], $this->now);
		$this->assertTrue($this->isWorking());
		$this->assertFalse($this->isWorking('bert'));

		$this->now += WorkingRuns::SCAN_IDLE_SECONDS;
		$this->assertTrue($this->isWorking());
		$this->now++;
		$this->assertFalse($this->isWorking());

		$this->scans->setPass('anna', 'scan1', 'library:1', null, $this->now);
		$this->assertTrue($this->isWorking());
		$this->scans->stop('anna', 'scan1');
		$this->assertFalse($this->isWorking());

		$this->scans->startScan('anna', 'scan2', [100 => '/Selektion'], $this->now);
		$this->scans->setPass('anna', 'scan2', FolderRow::DONE, $this->now, $this->now);
		$this->assertFalse($this->isWorking());
	}

	// spec: SELFOLDERS-002.31
	public function testAScanWorksWhileItsStartStillListsTheLibrary(): void {
		$listing = new FakeScanListing();
		$listing->folders = [100 => '/Selektion'];
		$listing->addCopy(100, 1, '/Selektion/a.jpg', 'h1');
		$during = [];
		$listing->whileListing = function () use (&$during): void {
			$during = [$this->isWorking(), $this->isWorking('bert'), $this->scans->folders('anna')];
		};
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn('scan1');
		$start = new ScanStart(new ScanService($this->scans, $listing, new FakePhotoReader(), $this->createStub(ITimeFactory::class), $random, new FakeVisualHashStore()), $this->locks);

		$this->assertSame('scan1', $start->start($user, [100])['scanId']);
		$this->assertSame([true, false, []], $during);
		$this->assertSame([], $this->locks->held);

		$listing->whileListing = static fn (): never => throw new \RuntimeException('the listing broke off');
		try {
			$start->start($user, [100]);
			$this->fail('The failure of the start is passed on.');
		} catch (\RuntimeException $failure) {
			$this->assertSame('the listing broke off', $failure->getMessage());
		}
		$this->assertSame([], $this->locks->held);
	}

	// spec: SELFOLDERS-002.31
	public function testTheLockOfAStartFitsCoresLockTableForTheLongestUserIdAndDiffersPerUser(): void {
		$keys = [ScanStart::lockKey(str_repeat('a', 63) . '1'), ScanStart::lockKey(str_repeat('a', 63) . '2')];

		$this->assertCount(2, array_unique($keys));
		$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, max(array_map(strlen(...), $keys)));
	}

	/** @return array<string, array{CopyJobState, bool}> */
	public static function copyStates(): array {
		return ['running' => [CopyJobState::Running, true], 'undoing' => [CopyJobState::Undoing, true], 'done' => [CopyJobState::Done, false], 'failed' => [CopyJobState::Failed, false]];
	}

	// spec: SELFOLDERS-002.31
	#[DataProvider('copyStates')]
	public function testACopyJobWorksWhileItIsOpen(CopyJobState $state, bool $working): void {
		$this->copies->create(new CopyJob(0, 'anna', '/Target', 7, CopyMode::cases()[0], CopyConflict::cases()[0], false, false, $state, null, 1, 1, 1), []);

		$this->assertSame($working, $this->isWorking());
	}

	// spec: SELFOLDERS-002.31
	public function testATrashRunWorksUntilItHasAnEnd(): void {
		$this->rejects->save('anna', ['end' => null]);
		$this->assertTrue($this->isWorking());
		$this->rejects->save('anna', ['end' => 'done']);
		$this->assertFalse($this->isWorking());

		$this->orphans->save('anna', ['end' => null]);
		$this->assertTrue($this->isWorking());
		$this->orphans->save('anna', ['end' => 'stopped']);
		$this->assertFalse($this->isWorking());
	}

	// spec: SELFOLDERS-002.31
	public function testATagRunWorksWhileAWorkerHoldsIt(): void {
		$this->runs->save('anna', new ServerRun(TagRuns::KIND, 'run1', RunState::Running));
		$this->assertFalse($this->isWorking());

		$this->runs->save('anna', new ServerRun(TagRuns::KIND, 'run1', RunState::Running, lease: WorkerLease::from('worker', $this->now)));
		$this->assertTrue($this->isWorking());
		$this->assertFalse($this->isWorking('bert'));

		$this->now += 10_000;
		$this->assertFalse($this->isWorking());
	}

	// spec: SELFOLDERS-002.31
	public function testASimilarityRunWorksWhileItHoldsItsLock(): void {
		$this->locks->held[ServerHashRun::lockKey('anna')] = ILockingProvider::LOCK_EXCLUSIVE;

		$this->assertTrue($this->isWorking());
		$this->assertFalse($this->isWorking('bert'));
	}
}
