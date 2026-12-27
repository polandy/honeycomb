<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Copy;

use OCA\Honeycomb\BackgroundJob\CopyPhotos;
use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Copy\CopyJobNotFoundException;
use OCA\Honeycomb\Service\Copy\CopyJobRunningException;
use OCA\Honeycomb\Service\Copy\QuotaExceededException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The probe, the start's refusals, the list and the status of copy jobs (MOVE-006). */
final class CopyJobServiceTest extends TestCase {
	use CopyFixture;

	// spec: MOVE-006.1
	public function testTheProbeTellsWritableFreeSpaceNeededBytesAndTakenNames(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.RAF', 11 => '/Out/Other.JPG']);
		$this->freeSpace = 10_000;

		$plan = $this->planner()->plan($this->treeUser(), '/Out', 'whole', [self::pairPicture(), self::picture([[4, 'rendered']])]);

		$this->assertSame(['target' => '/Out', 'writable' => true, 'freeBytes' => 10_000, 'neededBytes' => 100 + 200 + 300 + 400, 'fits' => true, 'inLibrary' => true, 'existing' => ['A.RAF'], 'notPermitted' => 0], $plan);
	}

	// spec: MOVE-006.37
	public function testTheProbeCountsThePhotosOfAShareWithoutDownloadAndLeavesThemOut(): void {
		$this->pair();
		$this->addFiles([10 => '/Shared/C.RAF', 11 => '/Shared/C.JPG', 12 => '/Out/C.JPG']);
		$this->noDownload['/Shared'] = true;

		$plan = $this->planner()->plan($this->treeUser(), '/Out', 'whole', [self::picture([[10, 'raw'], [11, 'rendered']]), self::picture([[4, 'rendered']])]);

		$this->assertSame([1, 400, []], [$plan['notPermitted'], $plan['neededBytes'], $plan['existing']]);
	}

	// spec: MOVE-006.37
	public function testTheProbeAllowsACopyWithinTheShareWithoutDownload(): void {
		$this->addFiles([10 => '/Shared/C.JPG']);
		$this->addFolder('/Shared/Sorted');
		$this->noDownload['/Shared'] = true;

		$plan = $this->planner()->plan($this->treeUser(), '/Shared/Sorted', 'whole', [self::picture([[10, 'rendered']])]);

		$this->assertSame([0, 1000], [$plan['notPermitted'], $plan['neededBytes']]);
	}

	// spec: MOVE-006.1
	public function testTheProbeOfAReadOnlyTargetSaysNotWritableAndCountsOnlyTheMode(): void {
		$this->pair();
		$this->readOnly['/Out'] = true;
		$this->freeSpace = 150;

		$plan = $this->planner()->plan($this->treeUser(), '/Out', 'jpeg', [self::pairPicture()]);

		$this->assertFalse($plan['writable']);
		$this->assertSame(200, $plan['neededBytes']);
		$this->assertFalse($plan['fits']);
	}

	// spec: MOVE-006.2
	public function testAMissingOrUnreadableTargetIsRefusedAndNothingIsStored(): void {
		$this->pair();
		$this->addFolder('/Hidden/Inner');
		$this->unreadable['/Hidden'] = true;

		$failures = [];
		foreach (['/Nowhere', '/In/A.JPG', '/Hidden/Inner'] as $target) {
			foreach ([fn (): array => $this->planner()->plan($this->treeUser(), $target, 'whole', [self::pairPicture()]), fn (): array => $this->start([self::pairPicture()], $target)] as $call) {
				try {
					$call();
				} catch (FolderNotFoundException|FolderNotReadableException $e) {
					$failures[] = $e::class;
				}
			}
		}

		$this->assertSame([FolderNotFoundException::class, FolderNotFoundException::class, FolderNotFoundException::class, FolderNotFoundException::class, FolderNotReadableException::class, FolderNotReadableException::class], $failures);
		$this->assertSame([], $this->store()->jobs);
		$this->assertSame([], $this->queue);
	}

	// spec: MOVE-006.3
	public function testAReadOnlyTargetIsRefusedAndNothingIsQueued(): void {
		$this->pair();
		$this->readOnly['/Out'] = true;

		$this->expectException(FolderNotWritableException::class);
		try {
			$this->start([self::pairPicture()]);
		} finally {
			$this->assertSame([], $this->store()->jobs);
			$this->assertSame([], $this->queue);
		}
	}

	// spec: MOVE-006.4
	public function testBytesOverTheFreeSpaceAreRefusedBeforeTheStart(): void {
		$this->pair();
		$this->freeSpace = 599;

		$this->expectException(QuotaExceededException::class);
		try {
			$this->start([self::pairPicture()]);
		} finally {
			$this->assertSame([], $this->store()->jobs);
			$this->assertSame([], $this->queue);
		}
	}

	// spec: MOVE-006.4
	public function testBytesThatJustFitStart(): void {
		$this->pair();
		$this->freeSpace = 600;

		$job = $this->start([self::pairPicture()]);

		$this->assertSame('running', $job['state']);
	}

	// spec: MOVE-006.5
	public function testTheStartStoresTheJobAndQueuesItForTheJobRunner(): void {
		$this->pair();

		$job = $this->start([self::pairPicture(), self::picture([[4, 'rendered']])], '/Out', 'raw', 'skip', true);

		$this->assertSame(['id' => 1, 'state' => 'running', 'reason' => null, 'target' => '/Out', 'what' => 'raw', 'conflict' => 'skip', 'writeDecisions' => true, 'total' => 2,
			'counts' => ['pending' => 2, 'copied' => 0, 'skipped' => 0, 'failed' => 0, 'undone' => 0], 'halfCopy' => false, 'photos' => [], 'createdAt' => 1_000, 'updatedAt' => 1_000], $job);
		$this->assertSame([[CopyPhotos::class, ['jobId' => 1]]], $this->queue);
		$this->assertSame([], $this->filesIn('/Out'));
	}

	/** @return array<string, array{array<string, mixed>, Reason}> */
	public static function malformed(): array {
		$file = ['fileId' => 1, 'etag' => 'etag-1', 'kind' => 'raw'];
		return [
			'unknown mode' => [['what' => 'all'], Reason::BadValue],
			'unknown conflict rule' => [['conflict' => 'overwrite'], Reason::BadValue],
			'unknown kind' => [['pictures' => [['files' => [['kind' => 'video'] + $file]]]], Reason::BadValue],
			'missing ETag' => [['pictures' => [['files' => [['fileId' => 1, 'kind' => 'raw']]]]], Reason::BadEtag],
			'bad path' => [['target' => '/In/../Out'], Reason::BadPath],
			'not XMP' => [['pictures' => [['files' => [$file], 'xmp' => 'plain text']]], Reason::NotXmp],
			'no pictures' => [['pictures' => []], Reason::NotAList],
			'a file twice' => [['pictures' => [['files' => [$file]], ['files' => [$file]]]], Reason::Duplicate],
			'flag not boolean' => [['writeDecisions' => 'yes'], Reason::BadValue],
		];
	}

	// spec: MOVE-006.21
	/** @param array<string, mixed> $override */
	#[DataProvider('malformed')]
	public function testAMalformedRequestIsRefusedWithItsReasonAndStoresNothing(array $override, Reason $reason): void {
		$this->pair();
		$request = $override + ['target' => '/Out', 'what' => 'whole', 'conflict' => 'suffix', 'writeDecisions' => false, 'pictures' => [self::pairPicture()]];

		try {
			$this->service()->start($this->treeUser(), $request['target'], $request['what'], $request['conflict'], $request['writeDecisions'], false, $request['pictures']);
			$this->fail('The request was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame($reason, $e->reason);
		}
		$this->assertSame([], $this->store()->jobs);
		$this->assertSame([], $this->queue);
	}

	// spec: MOVE-006.23
	public function testReplaceWithTheTrashBinOffIsRefused(): void {
		$this->pair();
		$this->trashBinOn = false;

		$this->expectException(TrashBinDisabledException::class);
		try {
			$this->start([self::pairPicture()], conflict: 'replace');
		} finally {
			$this->assertSame([], $this->store()->jobs);
		}
	}

	// spec: MOVE-006.23
	public function testReplaceWhileTheOriginalsAreProtectedIsRefusedButASuffixCopyStarts(): void {
		$this->pair();
		$this->protectOriginals = 'yes';

		$this->assertSame('running', $this->start([self::pairPicture()])['state']);
		$this->expectException(OriginalsProtectedException::class);
		$this->start([self::picture([[4, 'rendered']])], conflict: 'replace');
	}

	// spec: MOVE-006.23
	public function testUndoWithTheTrashBinOffIsRefused(): void {
		$this->store()->jobs[1] = $this->storedJob(1, 'alice', CopyJobState::Done);
		$this->trashBinOn = false;

		$this->expectException(TrashBinDisabledException::class);
		try {
			$this->service()->undo($this->treeUser(), 1);
		} finally {
			$this->assertSame(CopyJobState::Done, $this->store()->jobs[1]->state);
		}
	}

	// spec: MOVE-006.17
	public function testUndoOfAJobThatHasNotEndedIsRefused(): void {
		$this->store()->jobs[1] = $this->storedJob(1, 'alice', CopyJobState::Running);

		$this->expectException(CopyJobRunningException::class);
		$this->service()->undo($this->treeUser(), 1);
	}

	// spec: MOVE-006.38
	public function testEachUsersCopyAndUndoRunInThatUsersNameAndNobodyIsNamedAfter(): void {
		$this->addFiles([1 => '/In/A.JPG', 2 => '/In/B.JPG']);
		$this->addFolder('/Out');
		$this->addFolder('/Bob');
		$this->start([self::picture([[1, 'rendered']])]);
		$this->service()->start($this->bob(), '/Bob', 'whole', 'suffix', false, false, [self::picture([[2, 'rendered']])]);
		$actors = [];
		foreach ([1, 2] as $id) {
			$this->afterCopy[$id] = function () use ($id, &$actors): void {
				$actors[$id] = $this->actor;
			};
		}

		$this->runQueued();

		$this->assertSame([1 => 'alice', 2 => 'bob'], $actors);
		$this->assertNull($this->actor);

		$undone = null;
		$this->afterDelete[$this->filesIn('/Out')['/Out/A.JPG']] = function () use (&$undone): void {
			$undone = $this->actor;
		};
		$this->service()->undo($this->treeUser(), 1);
		$this->runQueued();

		$this->assertSame('alice', $undone);
		$this->assertNull($this->actor);
	}

	// spec: MOVE-006.38
	public function testNobodyStaysNamedAfterACopyRunThatThrows(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$seen = null;
		$this->store()->afterSave = function () use (&$seen): void {
			$seen = $this->actor;
			throw new \Error('boom');
		};

		try {
			$this->runQueued();
			$this->fail('the run throws');
		} catch (\Error $e) {
			$this->assertSame('boom', $e->getMessage());
		}

		$this->assertSame('alice', $seen);
		$this->assertNull($this->actor);
	}

	// spec: MOVE-006.20
	public function testAReopenedPageFindsTheUsersJobsNewestFirstAndNoOneElses(): void {
		$this->store()->jobs[1] = $this->storedJob(1, 'alice', CopyJobState::Done);
		$this->store()->jobs[2] = $this->storedJob(2, 'bob', CopyJobState::Running);
		$this->store()->jobs[3] = $this->storedJob(3, 'alice', CopyJobState::Running);

		$jobs = $this->service()->jobs($this->treeUser());

		$this->assertSame([[3, 'running'], [1, 'done']], array_map(static fn (array $job): array => [$job['id'], $job['state']], $jobs));
		$this->assertSame('done', $this->service()->status($this->treeUser(), 1)['state']);
		$this->expectException(CopyJobNotFoundException::class);
		$this->service()->status($this->treeUser(), 2);
	}

	// spec: MOVE-006.20
	public function testStopAndUndoOfAnotherUsersJobAnswerNotFound(): void {
		$this->store()->jobs[2] = $this->storedJob(2, 'bob', CopyJobState::Running);

		$refused = [];
		foreach (['stop', 'undo'] as $action) {
			try {
				$this->service()->{$action}($this->treeUser(), 2);
			} catch (CopyJobNotFoundException $e) {
				$refused[] = $action;
			}
		}
		$this->assertSame(['stop', 'undo'], $refused);
		$this->assertSame(CopyJobState::Running, $this->store()->jobs[2]->state);
	}

	private function storedJob(int $id, string $userId, CopyJobState $state): CopyJob {
		return new CopyJob($id, $userId, '/Out', 2001, CopyMode::Whole, CopyConflict::Suffix, false, false, $state, null, 0, 900 + $id, 900 + $id);
	}
}
