<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCP\Files\GenericFileException;
use OCP\Files\ISetupManager;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The copy job as Nextcloud's job runner runs it, with no request of the client after the start (MOVE-006). */
final class CopyRunnerTest extends TestCase {
	use CopyFixture;

	// spec: MOVE-006.5
	public function testTheJobRunsToItsEndWithNoClientRequestAfterTheStart(): void {
		$this->pair();
		$this->start([self::pairPicture(), self::picture([[4, 'rendered']])]);

		$this->runQueued();

		$this->assertSame(['/Out/A.JPG', '/Out/A.RAF', '/Out/A.RAF.xmp', '/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->assertSame(['/In/A.JPG', '/In/A.RAF', '/In/A.RAF.xmp', '/In/B.JPG'], array_keys($this->filesIn('/In')));
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame('done', $job['state']);
		$this->assertSame(['pending' => 0, 'copied' => 2, 'skipped' => 0, 'failed' => 0, 'undone' => 0], $job['counts']);
		$this->assertSame([], $this->queue);
	}

	// spec: MOVE-006.44
	public function testTheFileSystemIsTornDownBeforeEachCopyJobTouchesAFile(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$this->start([self::picture([[4, 'rendered']])]);
		$copiedBefore = [];
		$setup = $this->createStub(ISetupManager::class);
		$setup->method('tearDown')->willReturnCallback(function () use (&$copiedBefore): void {
			$copiedBefore[] = count($this->filesIn('/Out'));
		});
		$this->fileSystem = $setup;

		$this->runQueued();

		$this->assertSame([0, 3], $copiedBefore);
	}

	/** @return array<string, array{string, list<string>}> */
	public static function modes(): array {
		return [
			'whole' => ['whole', ['/Out/A.JPG', '/Out/A.RAF', '/Out/A.RAF.xmp']],
			'raw' => ['raw', ['/Out/A.RAF', '/Out/A.RAF.xmp']],
			'jpeg' => ['jpeg', ['/Out/A.JPG']],
		];
	}

	// spec: MOVE-006.6
	/** @param list<string> $copied */
	#[DataProvider('modes')]
	public function testTheModeChoosesTheFiles(string $what, array $copied): void {
		$this->pair();
		$this->start([self::pairPicture()], what: $what);

		$this->runQueued();

		$this->assertSame($copied, array_keys($this->filesIn('/Out')));
	}

	// spec: MOVE-006.6
	public function testAPhotoWithoutAFileOfTheModeIsSkippedWithNothing(): void {
		$this->addFiles([5 => '/In/C.NEF']);
		$this->addFolder('/Out');
		$this->start([self::picture([[5, 'raw']])], what: 'jpeg');

		$this->runQueued();

		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertSame([['pictureId' => 5, 'result' => 'skipped', 'files' => [['fileId' => 5, 'name' => '', 'result' => 'skipped', 'reason' => 'nothing']]]], $this->service()->status($this->treeUser(), 1)['photos']);
	}

	// spec: MOVE-006.37
	public function testAPhotoOfAShareWithoutDownloadIsNotPermittedAndTheNextOneStillGoes(): void {
		$this->pair();
		$this->addFiles([10 => '/Shared/C.RAF', 11 => '/Shared/C.JPG']);
		$this->noDownload['/Shared'] = true;
		$this->start([self::picture([[10, 'raw'], [11, 'rendered']]), self::picture([[4, 'rendered']])]);

		$this->runQueued();

		$this->assertSame(['/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->assertSame([], $this->trashed);
		$this->assertSame(['pictureId' => 10, 'result' => 'failed', 'files' => [
			['fileId' => 10, 'name' => '', 'result' => 'failed', 'reason' => 'notPermitted'],
			['fileId' => 11, 'name' => '', 'result' => 'failed', 'reason' => 'notPermitted'],
		]], $this->service()->status($this->treeUser(), 1)['photos'][0]);
	}

	// spec: MOVE-006.37
	public function testAPhotoOfAShareWithoutDownloadIsCopiedWithinTheShare(): void {
		$this->addFiles([10 => '/Shared/C.JPG']);
		$this->addFolder('/Shared/Sorted');
		$this->noDownload['/Shared'] = true;
		$this->start([self::picture([[10, 'rendered']])], '/Shared/Sorted');

		$this->runQueued();

		$this->assertSame(['/Shared/Sorted/C.JPG'], array_keys($this->filesIn('/Shared/Sorted')));
	}

	// spec: MOVE-006.7
	public function testAPhotoIsCopiedAllOrNothingAndTheNextOneStillGoes(): void {
		$this->pair();
		$this->copyFailures[2] = new GenericFileException('disk error');
		$this->start([self::pairPicture(), self::picture([[4, 'rendered']])]);

		$this->runQueued();

		$this->assertSame(['/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->assertSame([5000], $this->trashed);
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame('done', $job['state']);
		$this->assertSame(['pictureId' => 1, 'result' => 'failed', 'files' => [
			['fileId' => 1, 'name' => 'A.RAF', 'result' => 'skipped', 'reason' => 'skipped'],
			['fileId' => 2, 'name' => 'A.JPG', 'result' => 'failed', 'reason' => 'failed'],
			['fileId' => 3, 'name' => 'A.RAF.xmp', 'result' => 'skipped', 'reason' => 'skipped'],
		]], $job['photos'][0]);
		$this->assertSame(['pending' => 0, 'copied' => 1, 'skipped' => 0, 'failed' => 1, 'undone' => 0], $job['counts']);
	}

	// spec: MOVE-006.8
	public function testAChangedSourceFailsItsPhotoBeforeAnythingIsCopied(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$this->fileChanges[2] = 1;

		$this->runQueued();

		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertSame(['skipped', 'changed', 'skipped'], array_column($this->service()->status($this->treeUser(), 1)['photos'][0]['files'], 'reason'));
	}

	// spec: MOVE-006.9
	public function testSuffixGivesTheWholePhotoOneFreeSuffix(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG', 11 => '/Out/A (2).RAF']);
		$this->start([self::pairPicture()]);

		$this->runQueued();

		$this->assertSame(['/Out/A (2).RAF' => 11, '/Out/A (3).JPG' => 5001, '/Out/A (3).RAF' => 5000, '/Out/A (3).RAF.xmp' => 5002, '/Out/A.JPG' => 10], $this->filesIn('/Out'));
		$this->assertSame([], $this->trashed);
	}

	// spec: MOVE-006.10
	public function testSkipLeavesAPhotoWithATakenName(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->start([self::pairPicture(), self::picture([[4, 'rendered']])], conflict: 'skip');

		$this->runQueued();

		$this->assertSame(['/Out/A.JPG' => 10, '/Out/B.JPG' => 5000], $this->filesIn('/Out'));
		$this->assertSame(['pictureId' => 1, 'result' => 'skipped', 'files' => [
			['fileId' => 1, 'name' => 'A.RAF', 'result' => 'skipped'],
			['fileId' => 2, 'name' => 'A.JPG', 'result' => 'skipped', 'reason' => 'exists'],
			['fileId' => 3, 'name' => 'A.RAF.xmp', 'result' => 'skipped'],
		]], $this->service()->status($this->treeUser(), 1)['photos'][0]);
	}

	// spec: MOVE-006.11
	public function testReplaceSendsTheTakenFileToTheTrashBin(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->start([self::pairPicture()], conflict: 'replace');

		$this->runQueued();

		$this->assertSame([10], $this->trashed);
		$this->assertSame(['/Out/A.JPG' => 5001, '/Out/A.RAF' => 5000, '/Out/A.RAF.xmp' => 5002], $this->filesIn('/Out'));
		$this->assertSame(['fileId' => 2, 'name' => 'A.JPG', 'result' => 'copied', 'newFileId' => 5001, 'path' => '/Out/A.JPG', 'replaced' => true], $this->service()->status($this->treeUser(), 1)['photos'][0]['files'][1]);
	}

	// spec: MOVE-006.12
	public function testReplaceOfAFileTheTrashBinWouldNotKeepFailsWithoutTheWarning(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->noTrashBin[10] = true;
		$this->start([self::pairPicture()], conflict: 'replace');

		$this->runQueued();

		$this->assertSame(['/Out/A.JPG' => 10], $this->filesIn('/Out'));
		$this->assertSame('noTrashBin', $this->service()->status($this->treeUser(), 1)['photos'][0]['files'][1]['reason']);
	}

	// spec: MOVE-006.12
	public function testReplaceDeletesForGoodOnceTheWarningWasConfirmed(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->noTrashBin[10] = true;
		$this->start([self::pairPicture()], conflict: 'replace', permanent: true);

		$this->runQueued();

		$this->assertSame([10], $this->trashed);
		$this->assertSame(5001, $this->filesIn('/Out')['/Out/A.JPG']);
		$this->assertSame(['copy', 'replace', 'copy', 'copy'], array_column($this->recorder()->lines(), 'action'));
	}

	// spec: MOVE-006.12
	public function testThePermanentConfirmationDoesNotOutrankTheAdmin(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->noTrashBin[10] = true;
		$this->allowPermanentDelete = 'no';
		$this->start([self::pairPicture()], conflict: 'replace', permanent: true);

		$this->runQueued();

		$this->assertSame(['/Out/A.JPG' => 10], $this->filesIn('/Out'));
	}

	// spec: MOVE-006.13
	public function testWriteDecisionsWritesTheSentPacketIntoTheCopiedOrANewSidecar(): void {
		$this->pair();
		$this->addFiles([5 => '/In/C.NEF']);
		$this->start([self::pairPicture(self::packet('pair')), self::picture([[5, 'raw']], self::packet('c'))], writeDecisions: true);

		$this->runQueued();

		$out = $this->filesIn('/Out');
		$this->assertSame(['/Out/A.JPG', '/Out/A.RAF', '/Out/A.RAF.xmp', '/Out/C.NEF', '/Out/C.NEF.xmp'], array_keys($out));
		$this->assertSame(self::packet('pair'), $this->contents[$out['/Out/A.RAF.xmp']]);
		$this->assertSame(self::packet('c'), $this->contents[$out['/Out/C.NEF.xmp']]);
		$this->assertArrayNotHasKey(3, $this->contents);
		$this->assertSame(['fileId' => 0, 'name' => 'C.NEF.xmp', 'result' => 'copied', 'newFileId' => $out['/Out/C.NEF.xmp'], 'path' => '/Out/C.NEF.xmp', 'replaced' => false], $this->service()->status($this->treeUser(), 1)['photos'][1]['files'][1]);
	}

	// spec: MOVE-006.14
	public function testWithoutWriteDecisionsTheSidecarIsCopiedAsItIs(): void {
		$this->pair();
		$this->addFiles([5 => '/In/C.NEF']);
		$this->start([self::pairPicture(self::packet('pair')), self::picture([[5, 'raw']], self::packet('c'))]);

		$this->runQueued();

		$out = $this->filesIn('/Out');
		$this->assertSame(['/Out/A.JPG', '/Out/A.RAF', '/Out/A.RAF.xmp', '/Out/C.NEF'], array_keys($out));
		$this->assertSame('content-3', $this->contents[$out['/Out/A.RAF.xmp']]);
	}

	// spec: MOVE-006.15
	public function testRowsFollowACopyInsideTheLibraryAndNoneOutside(): void {
		$this->pair();
		$this->libraryRoots = ['/In', '/Library'];
		$this->addFolder('/Library/Sorted');
		$this->addFolder('/Outside');
		$picked = [1 => new FileFlag(1, Flag::Picked, true, 50, 'bob'), 2 => new FileFlag(2, Flag::Picked, false, 50, 'bob')];
		$this->flags()->rows = $picked;
		$this->start([self::pairPicture()], '/Library/Sorted');
		$this->start([self::pairPicture()], '/Outside');

		$this->runQueued();

		$inside = $this->filesIn('/Library/Sorted');
		$this->assertCount(3, $inside);
		$this->assertCount(3, $this->filesIn('/Outside'));
		$this->assertEquals([
			1 => $picked[1],
			2 => $picked[2],
			$inside['/Library/Sorted/A.RAF'] => new FileFlag($inside['/Library/Sorted/A.RAF'], Flag::Picked, true, 1_000, 'alice'),
			$inside['/Library/Sorted/A.JPG'] => new FileFlag($inside['/Library/Sorted/A.JPG'], Flag::Picked, false, 1_000, 'alice'),
		], $this->flags()->rows);
	}

	// spec: MOVE-006.16
	public function testStopEndsTheJobAfterThePhotoInFlight(): void {
		$this->pair();
		$this->addFiles([5 => '/In/C.NEF']);
		$this->start([self::picture([[4, 'rendered']]), self::pairPicture(), self::picture([[5, 'raw']])]);
		$this->store()->afterSave = function (CopyItem $item): void {
			if ($item->result === CopyPhotoResult::Copied) {
				$this->service()->stop($this->treeUser(), 1);
			}
		};

		$this->runQueued();

		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame('stopped', $job['state']);
		$this->assertSame(['pending' => 2, 'copied' => 1, 'skipped' => 0, 'failed' => 0, 'undone' => 0], $job['counts']);
		$this->assertSame(['/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->assertSame([], $this->queue);
	}

	// spec: MOVE-006.16
	public function testAJobNoWorkerHoldsStopsAtOnce(): void {
		$this->pair();
		$this->start([self::pairPicture()]);

		$this->assertSame('stopped', $this->service()->stop($this->treeUser(), 1)['state']);
		$this->runQueued();

		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertNull($this->store()->jobs[1]->leaseUntil);
	}

	// spec: MOVE-006.17
	public function testUndoTrashesOnlyTheFilesTheJobCreated(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG', 11 => '/Out/Mine.JPG']);
		$this->start([self::pairPicture(), self::picture([[4, 'rendered']])], conflict: 'replace');
		$this->runQueued();
		$replaced = $this->trashed;

		$this->assertSame('undoing', $this->service()->undo($this->treeUser(), 1)['state']);
		$this->runQueued();

		$this->assertSame([10], $replaced);
		$this->assertSame(['/Out/Mine.JPG' => 11], $this->filesIn('/Out'));
		$this->assertSame([10, 5000, 5001, 5002, 5003], $this->trashed);
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame('undone', $job['state']);
		$this->assertSame(['pending' => 0, 'copied' => 0, 'skipped' => 0, 'failed' => 0, 'undone' => 2], $job['counts']);
		$this->assertSame(['undone', 'undone', 'undone'], array_column($job['photos'][0]['files'], 'result'));
	}

	// spec: MOVE-006.17
	public function testUndoLeavesACopyThatChangedSince(): void {
		$this->pair();
		$this->start([self::picture([[4, 'rendered']])]);
		$this->runQueued();
		$this->fileChanges[5000] = 1;

		$this->service()->undo($this->treeUser(), 1);
		$this->runQueued();

		$this->assertSame(['/Out/B.JPG' => 5000], $this->filesIn('/Out'));
		$this->assertSame(['fileId' => 4, 'name' => 'B.JPG', 'result' => 'copied', 'reason' => 'changed', 'newFileId' => 5000, 'path' => '/Out/B.JPG', 'replaced' => false], $this->service()->status($this->treeUser(), 1)['photos'][0]['files'][0]);
	}

	// spec: MOVE-006.18
	public function testAnInterruptedJobResumesWithoutCopyingAPhotoTwice(): void {
		$this->pair();
		$this->start([self::picture([[4, 'rendered']]), self::pairPicture()]);
		$this->store()->afterSave = static function (CopyItem $item): void {
			if ($item->result === CopyPhotoResult::Copying && count($item->created) === 1 && $item->position === 1) {
				throw new \RuntimeException('the runner was stopped');
			}
		};
		try {
			$this->runQueued();
			$this->fail('The runner was not stopped');
		} catch (\RuntimeException $e) {
			$this->assertSame('the runner was stopped', $e->getMessage());
		}
		$this->store()->afterSave = null;
		$this->assertTrue($this->store()->takeLease(1, $this->now, $this->now + 300));
		$this->assertSame(['/Out/A.RAF', '/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->now += 301;

		$this->runQueued();

		$this->assertSame(['/Out/A.JPG', '/Out/A.RAF', '/Out/A.RAF.xmp', '/Out/B.JPG'], array_keys($this->filesIn('/Out')));
		$this->assertSame([5001], $this->trashed);
		$this->assertSame(['copy 4 /Out/B.JPG', 'copy 1 /Out/A.RAF', 'copy 1 /Out/A.RAF', 'copy 2 /Out/A.JPG', 'copy 3 /Out/A.RAF.xmp'], array_values(array_filter($this->log, static fn (string $line): bool => str_starts_with($line, 'copy '))));
		$this->assertSame('done', $this->service()->status($this->treeUser(), 1)['state']);
	}

	// spec: MOVE-006.19
	public function testASecondRunnerLeavesAJobAnotherHoldsAndKeepsItQueued(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$this->assertTrue($this->store()->takeLease(1, $this->now, $this->now + 300));

		$this->runQueued(1);

		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertSame(CopyJobState::Running, $this->store()->jobs[1]->state);
		$this->assertCount(1, $this->queue);
	}

	// spec: MOVE-006.24
	public function testReplaceIntoTheSourcesOwnFolderNeverTrashesTheSource(): void {
		$this->pair();
		$this->start([self::pairPicture()], target: '/In', conflict: 'replace');

		$this->runQueued();

		$this->assertSame([], $this->trashed);
		$this->assertSame(['/In/A.JPG' => 2, '/In/A.RAF' => 1, '/In/A.RAF.xmp' => 3, '/In/B.JPG' => 4], $this->filesIn('/In'));
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame(['source', 'source', 'source'], array_column($job['photos'][0]['files'], 'reason'));
		$this->assertSame('failed', $job['photos'][0]['result']);
	}

	// spec: MOVE-006.24
	public function testReplaceNeverTrashesASourceALaterPhotoOfTheJobNeeds(): void {
		$this->pair();
		$this->addFiles([20 => '/Other/B.JPG']);
		$this->start([self::picture([[20, 'rendered']]), self::picture([[4, 'rendered']])], target: '/In', conflict: 'replace');

		$this->runQueued();

		$this->assertSame([], $this->trashed);
		$this->assertSame(4, $this->filesIn('/In')['/In/B.JPG']);
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame(['source', 'source'], [$job['photos'][0]['files'][0]['reason'], $job['photos'][1]['files'][0]['reason']]);
		$this->assertSame(['pending' => 0, 'copied' => 0, 'skipped' => 0, 'failed' => 2, 'undone' => 0], $job['counts']);
	}

	// spec: MOVE-006.25
	public function testAJobWhoseUserIsGoneFailsAndLeavesTheQueue(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$this->aliceGone = true;

		$this->runQueued();

		$this->assertSame([CopyJobState::Failed, 'userGone'], [$this->store()->jobs[1]->state, $this->store()->jobs[1]->reason]);
		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertSame([], $this->queue);
	}

	// spec: MOVE-006.22
	public function testAVanishedTargetFailsTheJob(): void {
		$this->pair();
		$this->start([self::picture([[4, 'rendered']]), self::pairPicture()]);
		$this->store()->afterSave = function (CopyItem $item): void {
			if ($item->result === CopyPhotoResult::Copied) {
				unset($this->folders['/Out']);
			}
		};

		$this->runQueued();

		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame(['failed', 'targetGone'], [$job['state'], $job['reason']]);
		$this->assertSame(['pending' => 1, 'copied' => 1, 'skipped' => 0, 'failed' => 0, 'undone' => 0], $job['counts']);
		$this->assertSame([], $this->queue);
	}

	// spec: DELETE-001.22
	public function testReplaceWaitsForTheNextSecondWhenTheNameWasJustTrashed(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->start([self::pairPicture()], conflict: 'replace');
		$this->trashedElsewhere('A.JPG');

		$this->runQueued();

		$this->assertSame([10], $this->trashed);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	// spec: DELETE-001.22
	public function testAReplaceForGoodMakesNoTrashCopyAndDoesNotWait(): void {
		$this->pair();
		$this->addFiles([10 => '/Out/A.JPG']);
		$this->noTrashBin[10] = true;
		$this->start([self::pairPicture()], conflict: 'replace', permanent: true);
		$this->trashedElsewhere('A.JPG');

		$this->runQueued();

		$this->assertSame([10], $this->trashed);
		$this->assertSame([], $this->spacingClock()->pauses);
	}

	// spec: DELETE-001.22
	public function testTheCopiesOfAFailedPhotoWaitForTheNextSecondWhenTheirNameWasJustTrashed(): void {
		$this->pair();
		$this->copyFailures[2] = new GenericFileException('disk error');
		$this->start([self::pairPicture()]);
		$this->trashedElsewhere('A.RAF');

		$this->runQueued();

		$this->assertSame([5000], $this->trashed);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	// spec: DELETE-001.22
	public function testUndoWaitsForTheNextSecondWhenTheNameWasJustTrashed(): void {
		$this->pair();
		$this->start([self::picture([[4, 'rendered']])]);
		$this->runQueued();
		$this->service()->undo($this->treeUser(), 1);
		$this->trashedElsewhere('B.JPG');

		$this->runQueued();

		$this->assertSame([5000], $this->trashed);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	/** @return array<string, array{string}> */
	public static function conflictRules(): array {
		return ['suffix' => ['suffix'], 'skip' => ['skip'], 'replace' => ['replace']];
	}

	// spec: MOVE-006.39
	#[DataProvider('conflictRules')]
	public function testANameTakenWhileThePhotoIsCopiedIsNeverOverwritten(string $conflict): void {
		$this->pair();
		$this->afterCopy[1] = function (): void {
			$this->addFilesLater([50 => '/Out/A.JPG']);
		};
		$this->start([self::pairPicture()], conflict: $conflict);

		$this->runQueued();

		$this->assertSame([], $this->overwritten);
		$this->assertSame(['/Out/A.JPG' => 50], $this->filesIn('/Out'));
		$this->assertSame([5000], $this->trashed);
		$photo = $this->service()->status($this->treeUser(), 1)['photos'][0];
		$this->assertSame(['failed', ['skipped', 'exists', 'skipped']], [$photo['result'], array_column($photo['files'], 'reason')]);
	}

	// spec: MOVE-006.39
	public function testANewSidecarNeverOverwritesOneThatTookItsName(): void {
		$this->addFiles([5 => '/In/C.NEF']);
		$this->addFolder('/Out');
		$this->afterCopy[5] = function (): void {
			$this->addFilesLater([50 => '/Out/C.NEF.xmp']);
		};
		$this->start([self::picture([[5, 'raw']], self::packet('c'))], writeDecisions: true);

		$this->runQueued();

		$this->assertSame([], $this->overwritten);
		$this->assertSame(['/Out/C.NEF.xmp' => 50], $this->filesIn('/Out'));
		$this->assertSame(['skipped', 'exists'], array_column($this->service()->status($this->treeUser(), 1)['photos'][0]['files'], 'reason'));
	}

	// spec: MOVE-006.40
	public function testReplaceNeverTrashesACopyTheSameJobMade(): void {
		$this->addFiles([100 => '/100/IMG.JPG', 101 => '/101/IMG.JPG', 10 => '/Out/IMG.JPG']);
		$this->start([self::picture([[100, 'rendered']]), self::picture([[101, 'rendered']])], conflict: 'replace');

		$this->runQueued();

		$this->assertSame([10], $this->trashed);
		$this->assertSame(['/Out/IMG.JPG' => 5000], $this->filesIn('/Out'));
		$this->assertSame('content-100', $this->contents[5000]);
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame(['pending' => 0, 'copied' => 1, 'skipped' => 0, 'failed' => 1, 'undone' => 0], $job['counts']);
		$this->assertSame(['fileId' => 101, 'name' => 'IMG.JPG', 'result' => 'failed', 'reason' => 'exists'], $job['photos'][1]['files'][0]);
	}

	// spec: MOVE-006.40
	public function testReplaceStillReplacesACopyAnEarlierJobMade(): void {
		$this->addFiles([100 => '/100/IMG.JPG', 101 => '/101/IMG.JPG']);
		$this->addFolder('/Out');
		$this->start([self::picture([[100, 'rendered']])], conflict: 'replace');
		$this->start([self::picture([[101, 'rendered']])], conflict: 'replace');

		$this->runQueued();

		$this->assertSame([5000], $this->trashed);
		$this->assertSame(['/Out/IMG.JPG' => 5001], $this->filesIn('/Out'));
	}

	// spec: MOVE-006.41
	#[DataProvider('conflictRules')]
	public function testAPhotoWhoseFilesShareANameIgnoringCaseIsNotCopied(string $conflict): void {
		$this->addFiles([1 => '/T/raw/IMG.RAF', 2 => '/T/jpg/IMG.JPG', 3 => '/T/raw/IMG.xmp', 4 => '/T/jpg/img.XMP']);
		$this->addFolder('/Out');
		$this->start([self::picture([[1, 'raw'], [2, 'rendered'], [3, 'sidecar'], [4, 'sidecar']])], conflict: $conflict);

		$this->runQueued();

		$this->assertSame([[], []], [$this->filesIn('/Out'), $this->trashed]);
		$photo = $this->service()->status($this->treeUser(), 1)['photos'][0];
		$this->assertSame(['pictureId' => 1, 'result' => 'failed', 'files' => [
			['fileId' => 1, 'name' => 'IMG.RAF', 'result' => 'skipped', 'reason' => 'skipped'],
			['fileId' => 2, 'name' => 'IMG.JPG', 'result' => 'skipped', 'reason' => 'skipped'],
			['fileId' => 3, 'name' => 'IMG.xmp', 'result' => 'failed', 'reason' => 'exists'],
			['fileId' => 4, 'name' => 'img.XMP', 'result' => 'failed', 'reason' => 'exists'],
		]], $photo);
	}

	/** Kills the runner after the RAW of the pair was copied; its lease has run out. */
	private function killedAfterTheRaw(): void {
		$this->pair();
		$this->start([self::pairPicture()]);
		$this->store()->afterSave = static function (CopyItem $item): void {
			if ($item->result === CopyPhotoResult::Copying && count($item->created) === 1) {
				throw new \RuntimeException('the runner was stopped');
			}
		};
		try {
			$this->runQueued();
			$this->fail('The runner was not stopped');
		} catch (\RuntimeException $e) {
			$this->assertSame('the runner was stopped', $e->getMessage());
		}
		$this->store()->afterSave = null;
		$this->assertSame(['/Out/A.RAF' => 5000], $this->filesIn('/Out'));
	}

	private function assertStoppedWithNothingCopied(string $state): void {
		$this->assertSame([], $this->filesIn('/Out'));
		$this->assertSame([5000], $this->trashed);
		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame($state, $job['state']);
		$this->assertFalse($job['halfCopy']);
		$this->assertSame(['pending' => 1, 'copied' => 0, 'skipped' => 0, 'failed' => 0, 'undone' => 0], $job['counts']);
		$this->assertSame([CopyPhotoResult::Pending, []], [$this->store()->items[1]->result, $this->store()->items[1]->created]);
		$this->assertNull($this->store()->jobs[1]->leaseUntil);
	}

	// spec: MOVE-006.42
	public function testStopAfterAKilledRunnerRemovesTheHalfCopy(): void {
		$this->killedAfterTheRaw();

		$this->service()->stop($this->treeUser(), 1);

		$this->assertStoppedWithNothingCopied('stopped');
	}

	// spec: MOVE-006.42
	public function testARunnerThatEndsAStoppingJobRemovesTheHalfCopy(): void {
		$this->killedAfterTheRaw();
		$this->store()->takeLease(1, $this->now, $this->now + 300);
		$this->assertSame('stopping', $this->service()->stop($this->treeUser(), 1)['state']);
		$this->assertSame(['/Out/A.RAF' => 5000], $this->filesIn('/Out'), 'another runner may still hold the job');
		$this->now += 301;

		$this->runQueued();

		$this->assertStoppedWithNothingCopied('stopped');
	}

	// spec: MOVE-006.42
	public function testATargetThatIsGoneTakesTheHalfCopyAlong(): void {
		$this->killedAfterTheRaw();
		$this->readOnly['/Out'] = true;

		$this->runQueued();

		$this->assertStoppedWithNothingCopied('failed');
	}

	// spec: MOVE-006.42
	public function testUndoRemovesAHalfCopyTheStopCouldNot(): void {
		$this->killedAfterTheRaw();
		$this->deleteFailures[5000] = new GenericFileException('disk error');
		$this->assertFalse($this->service()->status($this->treeUser(), 1)['halfCopy'], 'a job that goes on finishes the photo');
		$stopped = $this->service()->stop($this->treeUser(), 1);
		$this->assertSame(['stopped', true, 0], [$stopped['state'], $stopped['halfCopy'], $stopped['counts']['copied']]);
		$this->assertSame(['/Out/A.RAF' => 5000], $this->filesIn('/Out'));
		unset($this->deleteFailures[5000]);

		$this->service()->undo($this->treeUser(), 1);
		$this->runQueued();

		$this->assertStoppedWithNothingCopied('undone');
	}

	// spec: MOVE-006.42
	public function testAnUndoThatCannotRemoveTheHalfCopyCanBeAskedAgain(): void {
		$this->killedAfterTheRaw();
		$this->deleteFailures[5000] = new GenericFileException('disk error');
		$this->service()->stop($this->treeUser(), 1);

		$this->service()->undo($this->treeUser(), 1);
		$this->runQueued();

		$job = $this->service()->status($this->treeUser(), 1);
		$this->assertSame(['stopped', true], [$job['state'], $job['halfCopy']]);
		$this->assertSame(['/Out/A.RAF' => 5000], $this->filesIn('/Out'));
		unset($this->deleteFailures[5000]);

		$this->service()->undo($this->treeUser(), 1);
		$this->runQueued();

		$this->assertStoppedWithNothingCopied('undone');
	}
}
