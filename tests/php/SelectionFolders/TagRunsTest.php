<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanOnException;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\TagRunNotFoundException;
use OCA\Honeycomb\SelectionFolders\TagRunOnException;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\SelectionFolders\TagRunStartingException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** Step 1 and its removal as a server run: what it writes, logs and reports, and how it ends (SELFOLDERS-004, ADR 0134). */
final class TagRunsTest extends TestCase {
	use TagRunsFixture;

	private const string TAG = 'Selektion/trip-a-2010';

	#[\Override]
	protected function setUp(): void {
		$this->setUpTagRuns();
	}

	/** Starts step 1 over the photos and answers its id. */
	private function started(int ...$fileIds): string {
		return $this->tagRuns()->start($this->user(), [100], self::targets(self::TAG, ...$fileIds))['runId'];
	}

	/**
	 * Works on the run as the cron job does, to its end, and answers it.
	 * @return array{runId: string, state: string, mode: string, folders: list<int>, total: int, done: int, failedCount: int, failed: list<array{fileId: int, path: string, reason: string}>, unreached: list<array{folderId: int, fileId: int}>}
	 */
	private function worked(?LoggerInterface $logger = null): array {
		$status = $this->tagRuns($logger)->step($this->user(), 240);
		$this->assertNotNull($status);
		return $status;
	}

	/** @return list<array{string, int}> action and file of the run's log entries */
	private function logged(string $runId): array {
		return array_map(static fn (LogEntry $entry): array => [$entry->action, $entry->fileId], $this->store->logEntries('anna', $runId));
	}

	// spec: SELFOLDERS-004.17
	public function testAStartFixesThePhotosAndTheRunTagsThemAll(): void {
		$started = $this->tagRuns()->start($this->user(), [100], self::targets(self::TAG, 1, 2));

		$this->assertSame(['state' => 'running', 'mode' => 'tag', 'folders' => [100], 'total' => 2, 'done' => 0, 'failedCount' => 0, 'failed' => [], 'unreached' => []], array_diff_key($started, ['runId' => true]));
		$ended = $this->worked();

		$this->assertSame(['done', 2, 2], [$ended['state'], $ended['done'], $ended['total']]);
		$this->assertSame([[self::TAG], [self::TAG], []], [$this->sidecars->tags(1), $this->sidecars->tags(2), $this->sidecars->tags(3)]);
		$this->assertSame([['tagged', 1], ['tagged', 2]], $this->logged($started['runId']));
	}

	// spec: SELFOLDERS-004.17
	public function testAPageAndTheCronJobAtOnceWriteEachPhotoOnce(): void {
		$runId = $this->started(1, 2, 3);
		$this->sidecars->beforeSave = function () use ($runId): void {
			$this->sidecars->beforeSave = null;
			$this->worked();
			$this->tagRuns()->run($this->user(), $runId);
		};

		$this->assertSame('done', $this->worked()['state']);
		$this->assertSame([1, 2, 3], $this->sidecars->writes);
		$this->assertSame([['tagged', 1], ['tagged', 2], ['tagged', 3]], $this->logged($runId));
	}

	// spec: SELFOLDERS-004.14, SELFOLDERS-004.17
	public function testAPageWorksOnAtMostTenPhotosARequest(): void {
		foreach (range(6, 12) as $id) {
			$this->listing->addCopy(100, $id, "/selektion-trip-a-2010/$id.jpg", "hash-$id");
			$this->sidecars->photos[$id] = null;
		}
		$this->scans()->start($this->user(), [100]);
		$this->scans()->step($this->user(), 1_000);
		$runId = $this->started(...range(1, 12));

		$first = $this->tagRuns()->run($this->user(), $runId);
		$second = $this->tagRuns()->run($this->user(), $runId);

		$this->assertSame([['running', 10], ['done', 12]], [[$first['state'], $first['done']], [$second['state'], $second['done']]]);
	}

	// spec: SELFOLDERS-004.6
	public function testTheLogNamesATagBeforeItIsWritten(): void {
		$runId = $this->started(1);
		$before = null;
		$this->sidecars->beforeSave = function () use ($runId, &$before): void {
			$before = $this->logged($runId);
		};
		$this->worked();

		$this->assertSame([['tagged', 1]], $before);
	}

	// spec: SELFOLDERS-004.17
	public function testARunBrokenOffBetweenLogAndWriteGoesOnWithoutASecondEntry(): void {
		$runId = $this->started(1, 2);
		$this->store->logTags('anna', $runId, [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 1_000, null)]);

		$this->assertSame('done', $this->worked()['state']);

		$this->assertSame([self::TAG], $this->sidecars->tags(1));
		$this->assertSame([['tagged', 1], ['tagged', 2]], $this->logged($runId));
	}

	// spec: SELFOLDERS-004.17
	public function testARunBrokenOffAfterTheWriteDoesNotLogThePhotoAsSkipped(): void {
		$runId = $this->started(1);
		$this->sidecars->put(1, self::TAG);
		$this->store->logTags('anna', $runId, [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 1_000, null)]);

		$this->assertSame(['done', 0], [$this->worked()['state'], $this->worked()['failedCount']]);
		$this->assertSame([['tagged', 1]], $this->logged($runId));
		$this->assertSame([], $this->sidecars->writes);
	}

	// spec: SELFOLDERS-004.6
	public function testAPhotoThatHoldsTheTagIsLoggedAsSkippedOnce(): void {
		$this->sidecars->put(1, self::TAG);
		$first = $this->started(1);
		$this->worked();
		$second = $this->started(1);
		$this->worked();

		$this->assertSame([[['skipped', 1]], []], [$this->logged($first), $this->logged($second)]);
		$this->assertSame([], $this->sidecars->writes);
	}

	// spec: SELFOLDERS-004.9
	public function testAFailedPhotoIsReportedWithItsReasonAndTheOthersGoOn(): void {
		$this->sidecars->unopened[1] = TagFailure::Unsafe;
		$this->sidecars->unsaved[2] = TagFailure::ReadOnly;
		unset($this->sidecars->photos[3]);
		$runId = $this->started(1, 2, 3, 4);

		$ended = $this->worked();

		$this->assertSame(['done', 1, 3], [$ended['state'], $ended['done'], $ended['failedCount']]);
		$this->assertSame([
			['fileId' => 1, 'path' => '/now/1.jpg', 'reason' => 'unsafe'],
			['fileId' => 2, 'path' => '/now/2.jpg', 'reason' => 'read-only'],
			['fileId' => 3, 'path' => '/selektion-trip-a-2010/3.jpg', 'reason' => 'missing'],
		], $ended['failed']);
		$this->assertSame([['skipped', 1], ['tagged', 2], ['skipped', 3], ['tagged', 4]], $this->logged($runId));
	}

	// spec: SELFOLDERS-004.9
	public function testAnUnexpectedFailureOfOnePhotoIsLoggedAndTheRunGoesOn(): void {
		$this->sidecars->unsaved[1] = new \LogicException('unexpected');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A photo of a tag run failed', $this->callback(static fn (array $context): bool => $context['fileId'] === 1));
		$this->started(1, 2);

		$ended = $this->worked($logger);

		$this->assertSame(['done', ['unsaved'], 1], [$ended['state'], array_column($ended['failed'], 'reason'), $ended['done']]);
	}

	// spec: SELFOLDERS-004.17
	public function testTheWorkerAfterOneThatDiedGoesOnWhereItWas(): void {
		$runId = $this->started(1, 2);
		$this->queue->settleFailure = new \Error('the process died');
		$this->sidecars->beforeSave = function (int $fileId): void {
			if ($fileId === 1) {
				$this->clock->now += 1;
			}
		};

		$this->worked();
		$ended = $this->worked();

		$this->assertSame('done', $ended['state']);
		$this->assertSame([self::TAG], $this->sidecars->tags(2));
		$this->assertSame([['tagged', 1], ['tagged', 2]], $this->logged($runId));
	}

	// spec: SELFOLDERS-004.17
	public function testAPauseHoldsTheRunUntilItIsResumed(): void {
		$runId = $this->started(1);

		$this->assertSame('paused', $this->tagRuns()->ask($this->user(), $runId, RunState::Paused)['state']);
		$this->worked();
		$this->assertSame([], $this->sidecars->writes);

		$this->assertSame('running', $this->tagRuns()->resume($this->user(), $runId)['state']);
		$this->assertSame('done', $this->worked()['state']);
	}

	// spec: SELFOLDERS-004.5
	public function testAStopEndsTheRunWithWhatIsWritten(): void {
		$runId = $this->started(...range(1, 5));
		$this->sidecars->beforeSave = function () use ($runId): void {
			$this->sidecars->beforeSave = null;
			$this->assertSame('stopping', $this->tagRuns()->ask($this->user(), $runId, RunState::Stopped)['state']);
		};
		$this->worked();
		$this->assertSame('done', $this->tagState(), 'the chunk in flight held every photo');

		$second = $this->started(1);
		$stopped = $this->tagRuns()->ask($this->user(), $second, RunState::Stopped);
		$this->assertSame(['stopped', 0, 1, []], [$stopped['state'], $stopped['done'], $stopped['total'], $stopped['unreached']]);
	}

	// spec: SELFOLDERS-005.15
	public function testAnEndedRunNamesThePhotosItLoggedButDidNotWrite(): void {
		$runId = $this->started(1, 2);
		$this->store->logTags('anna', $runId, [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 1_000, null)]);

		$this->assertSame([], $this->tagRuns()->current($this->user())['unreached'] ?? null);
		$this->assertSame([['folderId' => 100, 'fileId' => 1]], $this->tagRuns()->ask($this->user(), $runId, RunState::Stopped)['unreached']);
	}

	// spec: SELFOLDERS-004.9
	public function testARetryTriesTheFailedPhotosButNoneThatIsGone(): void {
		$this->sidecars->unsaved[1] = TagFailure::Changed;
		unset($this->sidecars->photos[2]);
		$runId = $this->started(1, 2, 3);
		$this->worked();
		$this->sidecars->unsaved = [];

		$this->assertSame('running', $this->tagRuns()->retry($this->user(), $runId)['state']);
		$ended = $this->worked();

		$this->assertSame([$runId, 'done', 2, ['missing']], [$ended['runId'], $ended['state'], $ended['done'], array_column($ended['failed'], 'reason')]);
		$this->assertSame([3, 1], $this->sidecars->writes);
		$this->assertSame([['tagged', 1], ['skipped', 2], ['tagged', 3]], $this->logged($runId));
	}

	// spec: SELFOLDERS-004.9
	public function testARetryWithNothingToTryLeavesTheEndedRun(): void {
		$runId = $this->started(1);
		$this->worked();

		try {
			$this->tagRuns()->retry($this->user(), $runId);
			$this->fail('a run without a failed photo has nothing to try again');
		} catch (TagRunNotFoundException) {
			$this->assertSame('done', $this->tagState());
		}
	}

	// spec: SELFOLDERS-004.9
	public function testARetryAfterAStopLeavesThePhotosTheStopKeptBack(): void {
		$this->sidecars->unsaved[1] = TagFailure::Unsaved;
		$runId = $this->started(1, 2);
		$this->queue->settle('anna', 1, TagFailure::Unsaved, '/now/1.jpg');
		$this->tagRuns()->ask($this->user(), $runId, RunState::Stopped);
		$this->sidecars->unsaved = [];

		$this->tagRuns()->retry($this->user(), $runId);
		$ended = $this->worked();

		$this->assertSame(['stopped', 1, 2], [$ended['state'], $ended['done'], $ended['total']]);
		$this->assertSame([1], $this->sidecars->writes);
	}

	// spec: SELFOLDERS-004.7
	public function testARemovalTakesOffTheLoggedTagsAndLeavesOwnOnesAndThoseAnotherFolderHolds(): void {
		$this->sidecars->put(1, self::TAG, 'Own/tag');
		$this->sidecars->put(2, self::TAG, 'Selektion/shared');
		$this->store->startRun('anna', 'old', [100, 200], 900);
		$this->store->logTags('anna', 'old', [
			new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 900, null),
			new LogEntry(100, 2, [self::TAG, 'Selektion/shared'], LogEntry::TAGGED, 900, null),
			new LogEntry(200, 2, ['Selektion/shared'], LogEntry::TAGGED, 900, null),
			new LogEntry(100, 3, [self::TAG], LogEntry::SKIPPED, 900, null),
		]);

		$started = $this->tagRuns()->remove($this->user(), [100]);
		$ended = $this->worked();

		$this->assertSame(['remove', 2], [$started['mode'], $started['total']]);
		$this->assertSame(['done', 2], [$ended['state'], $ended['done']]);
		$this->assertSame([['Own/tag'], ['Selektion/shared']], [$this->sidecars->tags(1), $this->sidecars->tags(2)]);
		$this->assertSame([1_000, 1_000, null, null], array_map(static fn (LogEntry $entry): ?int => $entry->removedAt, $this->store->logEntries('anna', 'old')));
	}

	// spec: SELFOLDERS-004.7
	public function testARemovalMarksATagTheUserTookOffThemselvesWithoutAWrite(): void {
		$this->store->startRun('anna', 'old', [100], 900);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 900, null)]);

		$this->tagRuns()->remove($this->user(), [100]);

		$this->assertSame(1, $this->worked()['done']);
		$this->assertSame([], $this->sidecars->writes);
		$this->assertSame(1_000, $this->store->logEntries('anna', 'old')[0]->removedAt);
	}

	// spec: SELFOLDERS-004.13
	public function testARemovalReportsAGonePhotoOnlyWhileTheScanNamesIt(): void {
		unset($this->sidecars->photos[1]);
		$this->store->startRun('anna', 'old', [100], 900);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 900, null), new LogEntry(100, 77, [self::TAG], LogEntry::TAGGED, 900, null)]);

		$this->tagRuns()->remove($this->user(), [100]);
		$ended = $this->worked();

		$this->assertSame([['fileId' => 1, 'path' => '/selektion-trip-a-2010/1.jpg', 'reason' => 'missing']], $ended['failed']);
		$this->assertSame([1_000, 1_000], array_map(static fn (LogEntry $entry): ?int => $entry->removedAt, $this->store->logEntries('anna', 'old')));
	}

	// spec: SELFOLDERS-004.7
	public function testAPhotoWhoseRemovalFailsKeepsItsEntryOpen(): void {
		$this->sidecars->put(1, self::TAG);
		$this->sidecars->unsaved[1] = TagFailure::ReadOnly;
		$this->store->startRun('anna', 'old', [100], 900);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, [self::TAG], LogEntry::TAGGED, 900, null)]);

		$this->tagRuns()->remove($this->user(), [100]);

		$this->assertSame(['read-only'], array_column($this->worked()['failed'], 'reason'));
		$this->assertNull($this->store->logEntries('anna', 'old')[0]->removedAt);
	}

	// spec: SELFOLDERS-004.7
	public function testARemovalWithoutALoggedTagIsRefused(): void {
		$this->expectException(InvalidRequestException::class);
		$this->expectExceptionMessage('the log holds no tag for the folders');

		$this->tagRuns()->remove($this->user(), [100]);
	}

	// spec: SELFOLDERS-004.18
	public function testNoScanStartsOrGoesOnDuringATagRunEvenAPausedOne(): void {
		$scanId = $this->store->folders('anna')[0]->scanId;
		$runId = $this->started(1);
		foreach ([RunState::Running, RunState::Paused] as $state) {
			if ($state === RunState::Paused) {
				$this->tagRuns()->ask($this->user(), $runId, $state);
			}
			try {
				$this->scans()->start($this->user(), [100]);
				$this->fail('a scan started during a tag run');
			} catch (TagRunOnException) {
				$this->assertSame($scanId, $this->store->folders('anna')[0]->scanId);
				$this->assertSame('done', $this->state());
			}
		}

		$this->tagRuns()->ask($this->user(), $runId, RunState::Stopped);
		$this->assertNotSame($scanId, $this->scans()->start($this->user(), [100])['scanId']);
	}

	// spec: SELFOLDERS-004.18
	public function testNoTagRunStartsDuringAScanEvenAPausedOne(): void {
		$scanId = $this->scans()->start($this->user(), [100])['scanId'];
		$this->scans()->pause($this->user(), $scanId);
		try {
			$this->started(1);
			$this->fail('a tag run started during a scan');
		} catch (ScanOnException) {
			$this->assertNull($this->tagState());
		}

		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, $scanId, RunState::Failed));
		$this->started(1);
		$this->assertSame('running', $this->tagState());
		$this->expectException(TagRunOnException::class);
		$this->scans()->resume($this->user(), $scanId);
	}

	// spec: SELFOLDERS-004.18
	public function testAFailedTagRunDoesNotResumeDuringAScan(): void {
		$runId = $this->started(1);
		$this->runStore->save('anna', new ServerRun(TagRuns::KIND, $runId, RunState::Failed));
		$scanId = $this->scans()->start($this->user(), [100])['scanId'];
		try {
			$this->tagRuns()->resume($this->user(), $runId);
			$this->fail('a tag run went on during a scan');
		} catch (ScanOnException) {
			$this->assertSame('failed', $this->tagState());
			$this->assertSame([], $this->sidecars->writes);
		}

		$this->scans()->stop($this->user(), $scanId);
		$this->assertSame('running', $this->tagRuns()->resume($this->user(), $runId)['state']);
	}

	// spec: SELFOLDERS-004.18
	public function testATagChangeIsRefusedDuringARunAndForgetsAnEndedOneButATickDoesNeither(): void {
		$runId = $this->started(1);
		foreach ([['trip' => 'Asia 2009'], ['kind' => 'slideshow'], ['included' => false, 'trip' => 'Asia 2009']] as $changes) {
			try {
				$this->tagRuns()->setFolder($this->user(), $this->scanService(), 100, $changes);
				$this->fail('the tag of a folder changed during a run');
			} catch (TagRunOnException) {
				$this->assertSame([true, null, null], [$this->store->folders('anna')[0]->included, $this->store->folders('anna')[0]->trip, $this->store->folders('anna')[0]->kind]);
			}
		}
		$this->tagRuns()->setFolder($this->user(), $this->scanService(), 100, ['included' => false]);
		$this->assertSame(['running', false], [$this->tagState(), $this->store->folders('anna')[0]->included]);

		$this->tagRuns()->ask($this->user(), $runId, RunState::Stopped);
		$this->tagRuns()->setFolder($this->user(), $this->scanService(), 100, ['included' => true]);
		$this->assertSame('stopped', $this->tagState());
		$this->tagRuns()->setFolder($this->user(), $this->scanService(), 100, ['trip' => 'Asia 2009']);
		$this->assertNull($this->tagState());
	}

	// spec: SELFOLDERS-004.11
	public function testAStartStillPreparingRefusesASecondOneUntilItsLeaseLapsed(): void {
		$this->runStore->save('anna', new ServerRun(TagRuns::KIND, '', RunState::Running, lease: WorkerLease::from('preparing', $this->clock->now)));
		try {
			$this->started(1);
			$this->fail('started a second tag run');
		} catch (TagRunStartingException) {
			$this->assertNull($this->tagState());
		}
		$this->clock->now += WorkerLease::SECONDS;
		$this->started(1);

		$this->assertSame('running', $this->tagState());
	}

	// spec: SELFOLDERS-004.17
	public function testASecondStartAnswersTheRunThatIsOn(): void {
		$first = $this->started(1, 2);

		$this->assertSame($first, $this->started(3));
		$this->assertSame(2, $this->tagRuns()->current($this->user())['total'] ?? null);
	}

	// spec: SELFOLDERS-004.17
	public function testDismissForgetsAnEndedRunOnlyAndForgetDropsItsPhotosToo(): void {
		$runId = $this->started(1);
		$this->tagRuns()->dismiss($this->user());
		$this->assertSame('running', $this->tagState());

		$this->worked();
		$this->tagRuns()->dismiss($this->user());
		$this->assertNull($this->tagState());

		$this->started(2);
		$this->tagRuns()->forget('anna');
		$this->assertSame([null, []], [$this->tagState(), $this->queue->runs]);
		$this->expectException(TagRunNotFoundException::class);
		$this->tagRuns()->run($this->user(), $runId);
	}

	/** @return iterable<string, array{mixed, mixed, string}> */
	public static function malformedStarts(): iterable {
		$target = ['folderId' => 100, 'fileId' => 1, 'tags' => ['t']];
		$shape = 'a target has folderId, fileId and 1 to 4 tags';
		yield 'no folder' => [[], [$target], 'folders is a non-empty list'];
		yield 'a folder twice' => [[100, 100], [$target], 'a folder id is an integer, listed once'];
		yield 'a folder that was not scanned' => [[7], [$target], 'a folder is not one of the last scan'];
		yield 'no targets' => [[100], [], 'targets is a non-empty list'];
		yield 'targets that are no list' => [[100], 'x', 'targets is a non-empty list'];
		yield 'too many targets' => [[100], array_fill(0, 50_001, $target), 'at most 50000 targets'];
		yield 'a target that is no object' => [[100], ['x'], $shape];
		yield 'a folder outside the run' => [[100], [['folderId' => 5] + $target], 'the folder is not part of the run'];
		yield 'no tag' => [[100], [['tags' => []] + $target], $shape];
		yield 'five tags' => [[100], [['tags' => ['a', 'b', 'c', 'd', 'e']] + $target], $shape];
		yield 'a blank tag' => [[100], [['tags' => [' ']] + $target], $shape];
		yield 'a tag of 256 letters' => [[100], [['tags' => [str_repeat('ü', 256)]] + $target], $shape];
	}

	// spec: SELFOLDERS-004.11
	#[DataProvider('malformedStarts')]
	public function testRefusesAMalformedStartAndStoresNothing(mixed $folders, mixed $targets, string $message): void {
		try {
			$this->tagRuns()->start($this->user(), $folders, $targets);
			$this->fail('a malformed start was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertStringContainsString($message, $refused->getMessage());
		}
		$this->assertSame([null, []], [$this->store->latestRun('anna'), $this->queue->runs]);
	}

	// spec: SELFOLDERS-004.11
	public function testRefusesAFileThatIsNoPhotoOfTheScan(): void {
		$this->expectException(InvalidRequestException::class);

		$this->started(1, 99);
	}
}
