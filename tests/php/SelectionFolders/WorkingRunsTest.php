<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\WorkingRuns;
use OCA\Honeycomb\Tests\Service\FakeCopyJobStore;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\Trash\FakeOrphanedTrashJobs;
use OCA\Honeycomb\Tests\Service\Trash\FakeRejectsTrashRuns;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** What the reading ahead gives way to (SELFOLDERS-002.31). */
final class WorkingRunsTest extends TestCase {
	private FakeScanStore $scans;
	private FakeCopyJobStore $copies;
	private FakeRejectsTrashRuns $rejects;
	private FakeOrphanedTrashJobs $orphans;
	private FakeLockingProvider $locks;
	private int $now = 1_000;

	#[\Override]
	protected function setUp(): void {
		$this->scans = new FakeScanStore();
		$this->copies = new FakeCopyJobStore();
		$this->rejects = new FakeRejectsTrashRuns();
		$this->orphans = new FakeOrphanedTrashJobs();
		$this->locks = new FakeLockingProvider(-1);
	}

	private function isWorking(string $userId = 'anna'): bool {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return (new WorkingRuns($this->scans, $this->copies, $this->rejects, $this->orphans, $this->locks, $time))->isWorking($userId);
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
	public function testASimilarityRunWorksWhileItHoldsItsLock(): void {
		$this->locks->held['honeycomb/hash-run/anna'] = 1;

		$this->assertTrue($this->isWorking());
		$this->assertFalse($this->isWorking('bert'));
	}
}
