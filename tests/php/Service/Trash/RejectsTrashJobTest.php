<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\RejectsRunGoneException;
use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCA\Honeycomb\Service\Trash\RejectsTrashRun;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\IUser;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** @psalm-import-type View from RejectsTrashRun */
final class RejectsTrashJobTest extends TestCase {
	use RejectsRunFixture;

	/**
	 * Read through a method, so psalm does not keep what an earlier assertion saw.
	 *
	 * @return list<int>
	 */
	private function trashed(): array {
		return $this->trashed;
	}

	#[\Override]
	protected function setUp(): void {
		$this->setUpRun();
	}

	/**
	 * The run of an answer, failing without one.
	 * @param array{run: ?View} $status
	 * @return View
	 */
	private static function runOf(array $status): array {
		self::assertNotNull($status['run']);
		return $status['run'];
	}

	/**
	 * Each answer as picture id and the results of its files.
	 * @param View $run
	 * @return list<array{int, list<string>}>
	 */
	private static function answers(array $run): array {
		return array_map(static fn (array $answer): array => [$answer['id'], array_column($answer['files'], 'result')], $run['answers']);
	}

	/** @return View */
	private function current(int $after = 0, bool $full = false): array {
		return self::runOf($this->job()->status($this->user(), $after, $full));
	}

	// spec: DELETE-005.44
	public function testStartFixesThePicturesAndMovesNothingYet(): void {
		$this->rejectedFiles(1, 2);

		$run = self::runOf($this->job()->start($this->user(), self::pictures(1, 2)));

		$this->assertSame(['id' => 'run-token-1', 'state' => 'running', 'total' => 2, 'answered' => 0, 'reason' => null, 'answers' => [], 'pictures' => self::pictures(1, 2), 'queued' => [1, 2]], $run);
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-005.44
	public function testAMalformedStartStoresNothing(): void {
		foreach ([[], [['id' => 1, 'folder' => 'P', 'files' => [], 'bytes' => 1]], [...self::pictures(1), ...self::pictures(1)]] as $pictures) {
			try {
				$this->job()->start($this->user(), $pictures);
				$this->fail('A malformed start was stored');
			} catch (InvalidRequestException) {
				$this->assertSame([], $this->runs->stored);
			}
		}
	}

	// spec: DELETE-005.11, DELETE-005.45
	public function testAStepMovesChunkByChunkAndSavesAfterEach(): void {
		$this->rejectedFiles(...range(1, 12));
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));

		$first = self::runOf($this->job()->step($this->user(), 0));

		$this->assertSame(range(1, RejectsTrashJob::CHUNK_PICTURES), $this->trashed);
		$this->assertSame(['running', 10], [$first['state'], $first['answered']]);
		$second = self::runOf($this->job()->step($this->user(), 0, 10));
		$this->assertSame(range(1, 12), $this->trashed);
		$this->assertSame(['done', 12, [[11, ['trashed']], [12, ['trashed']]]], [$second['state'], $second['answered'], self::answers($second)]);
	}

	// spec: DELETE-005.13, DELETE-005.28
	public function testAPictureNoLongerRejectedIsSkippedAndNotDeleted(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));
		$this->flags()->rows[1] = new FileFlag(1, Flag::Picked, false, 100);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([2], $this->trashed);
		$this->assertSame([[1, ['decisionChanged']], [2, ['trashed']]], self::answers($run));
	}

	// spec: DELETE-006.11, DELETE-006.12
	public function testARawPictureGoesWithoutItsJpegAndKeepRawSetAfterTheStartWins(): void {
		foreach ([1, 4] as $raw) {
			$this->nodes[$raw] = $this->file($raw, "IMG_$raw.CR3", 'image/x-canon-cr3');
			$this->nodes[$raw + 1] = $this->file($raw + 1, "IMG_$raw.JPG");
			$this->flags()->rows[$raw + 1] = new FileFlag($raw + 1, Flag::Picked, false, 100);
		}
		$this->rejectedFiles(9);
		$raw = static fn (int $id): array => ['id' => $id, 'folder' => 'P', 'files' => [['fileId' => $id, 'etag' => "etag-$id"]], 'bytes' => 1, 'keep' => [$id + 1]];
		$this->job()->start($this->user(), [$raw(1), $raw(4), ...self::pictures(9)]);
		$this->flags()->rows[5] = new FileFlag(5, Flag::Picked, true, 100);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([9, 1], $this->trashed);
		$this->assertSame([[1, ['trashed']], [4, ['decisionChanged']], [9, ['trashed']]], self::answers($run));
		$this->assertArrayHasKey(2, $this->flags()->rows);
	}

	// spec: DELETE-006.11
	public function testAStartWhoseKeepIsNoListOfFileIdsStoresNothing(): void {
		foreach ([[], [0], ['2'], 'x', [1]] as $keep) {
			try {
				$this->job()->start($this->user(), [['id' => 1, 'folder' => 'P', 'files' => [['fileId' => 1, 'etag' => 'etag-1']], 'bytes' => 1, 'keep' => $keep]]);
				$this->fail('A malformed keep was stored');
			} catch (InvalidRequestException) {
				$this->assertSame([], $this->runs->stored);
			}
		}
	}

	// spec: DELETE-005.51
	public function testAChunkThatMovesNothingIsLoggedWithTheCountOfEachResult(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->job()->start($this->user(), self::pictures(1, 2, 3));
		foreach ([1, 2] as $fileId) {
			$this->flags()->rows[$fileId] = new FileFlag($fileId, Flag::Picked, false, 100);
		}
		unset($this->nodes[3]);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('A chunk of the delete-rejected run moved no file', ['user' => 'alice', 'pictures' => 3, 'results' => ['decisionChanged' => 2, 'notFound' => 1]]);

		$this->job($logger)->step($this->user(), 10);
	}

	// spec: DELETE-005.51
	public function testAChunkThatMovesAFileOrFindsAllGoneIsNotLogged(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('warning');
		$this->job($logger)->step($this->user(), 10);

		$this->rejectedFiles(3);
		$this->job()->start($this->user(), self::pictures(3));
		unset($this->nodes[3]);
		$this->job($logger)->step($this->user(), 10);
	}

	// spec: DELETE-005.13
	public function testAFileThatVanishedOrChangedIsSkippedAndNeverResolvedToAnother(): void {
		$this->rejectedFiles(1, 2, 3);
		$pictures = self::pictures(1, 2, 3);
		$pictures[2]['files'][0]['etag'] = 'stale';
		$this->job()->start($this->user(), $pictures);
		unset($this->nodes[1]);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([2], $this->trashed);
		$this->assertSame([[1, ['notFound']], [2, ['trashed']], [3, ['changed']]], self::answers($run));
	}

	// spec: DELETE-005.47
	public function testARunWhoseWorkerDiedBeforeItsSaveResumesWithoutDeletingTwice(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->job()->start($this->user(), self::pictures(1, 2, 3));
		$this->runs->savesLeft = 1;
		try {
			$this->job()->step($this->user(), 10);
			$this->fail('The worker did not die');
		} catch (\RuntimeException) {
			$this->assertSame([1, 2, 3], $this->trashed);
		}
		$this->runs->savesLeft = null;
		$this->nodes = [];

		$this->assertSame(['running', 0], [$this->current()['state'], self::runOf($this->job()->step($this->user(), 10))['answered']]);
		$this->clock()->now += RejectsTrashJob::LEASE_SECONDS;
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1, 2, 3], $this->trashed);
		$this->assertSame(['done', [[1, ['notFound']], [2, ['notFound']], [3, ['notFound']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.47
	public function testAWorkerLeavesARunAnotherWorkerHoldsUntilItsLeaseRunsOut(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), self::pictures(1));
		$stored = (array)json_decode($this->runs->stored['alice'], true);
		$stored['lease'] = ['token' => 'dead', 'until' => $this->clock()->now + 60];
		$this->runs->stored['alice'] = json_encode($stored, JSON_THROW_ON_ERROR);

		$this->job()->step($this->user(), 10);
		$this->assertSame([], $this->trashed);
		$this->clock()->now += 60;
		$this->job()->step($this->user(), 10);

		$this->assertSame([1], $this->trashed());
	}

	// spec: DELETE-005.48
	public function testATrashCallThatThrowsIsSentAgainAndFailsAfterThreeTries(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));
		$this->flags()->readFails = true;

		$this->job()->step($this->user(), 10);
		$this->job()->step($this->user(), 10);
		$this->assertSame(['running', 0], [$this->current()['state'], $this->current()['answered']]);
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([], $this->trashed);
		$this->assertSame(['done', [[1, ['failed']], [2, ['failed']]]], [$run['state'], self::answers($run)]);
		$this->flags()->readFails = false;
		$retried = self::runOf($this->job()->retry($this->user(), 2));
		$this->assertSame('running', $retried['state']);
		$this->job()->step($this->user(), 10);
		$this->assertSame([1, 2], $this->trashed());
	}

	// spec: DELETE-005.48
	public function testATrashCallThatThrowsOnceGoesOnWithTheSameChunk(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), self::pictures(1));
		$this->flags()->readFails = true;
		$this->job()->step($this->user(), 10);
		$this->flags()->readFails = false;

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1], $this->trashed);
		$this->assertSame(['done', [[1, ['trashed']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.12
	public function testStopEndsARunNoWorkerHoldsAtOnceAndMovesNothingMore(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));

		$this->assertSame('stopped', self::runOf($this->job()->stop($this->user(), 0))['state']);
		$this->job()->step($this->user(), 10);

		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-005.12
	public function testStopWhileAWorkerHoldsTheRunEndsItAfterTheChunkInFlight(): void {
		$this->rejectedFiles(...range(1, 12));
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));
		$this->job()->step($this->user(), 0);
		$stored = (array)json_decode($this->runs->stored['alice'], true);
		$stored['lease'] = ['token' => 'other', 'until' => $this->clock()->now + 60];
		$this->runs->stored['alice'] = json_encode($stored, JSON_THROW_ON_ERROR);

		$this->assertSame('stopping', self::runOf($this->job()->stop($this->user(), 0))['state']);
		$this->clock()->now += 60;
		$this->job()->step($this->user(), 10);

		$this->assertSame(range(1, 10), $this->trashed);
		$this->assertSame(['stopped', 10], [$this->current()['state'], $this->current()['answered']]);
	}

	// spec: DELETE-005.12, DELETE-005.27
	public function testADeleteConfirmedWhileTheRunStopsMovesOnlyItsOwnPhotos(): void {
		$this->rejectedFiles(...range(1, 13));
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', onDelete: function (): void {
			$this->assertSame('stopping', self::runOf($this->job()->stop($this->user(), 0))['state']);
			$this->assertSame('running', self::runOf($this->job()->start($this->user(), self::pictures(13)))['state']);
		});
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([...range(1, 10), 13], $this->trashed);
		$this->assertSame(['done', 13], [$run['state'], $run['total']]);
		$this->assertSame([[11, ['skipped']], [12, ['skipped']]], array_values(array_filter(self::answers($run), static fn (array $answer): bool => $answer[1] !== ['trashed'])));

		$this->assertSame('done', self::runOf($this->job()->retry($this->user(), 0))['state']);
		$this->job()->step($this->user(), 10);
		$this->assertSame([...range(1, 10), 13], $this->trashed);
	}

	// spec: DELETE-005.27, DELETE-005.45
	public function testAPhotoMovedForAStoppedDeleteCountsForTheLaterConfirmThatHoldsItsFile(): void {
		$this->rejectedFiles(1, 2);
		$pair = ['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0];
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function () use ($pair): void {
			$this->job()->stop($this->user(), 0);
			$this->job()->start($this->user(), [$pair]);
		});
		$this->job()->start($this->user(), self::pictures(2));

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([2, 1], $this->trashed());
		$this->assertSame(['done', 1, [[1, ['trashed', 'trashed']]]], [$run['state'], $run['total'], self::answers($run)]);
		$this->assertSame($run['answers'], $this->current()['answers']);
	}

	// spec: DELETE-005.27, DELETE-005.45
	public function testALaterConfirmOfAFileJustMovedIsAnsweredWithoutAnotherTrashCall(): void {
		$this->rejectedFiles(1, 2);
		$pair = ['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0];
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function (): void {
			$this->job()->stop($this->user(), 0);
			$this->job()->start($this->user(), self::pictures(2));
		});
		$this->job()->start($this->user(), [$pair]);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1, 2], $this->trashed);
		$this->assertSame(['done', [[2, ['trashed']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.27
	public function testAFileALaterConfirmAddsToAPhotoInFlightStillGoes(): void {
		$this->rejectedFiles(1, 2);
		$pair = ['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0];
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', onDelete: function () use ($pair): void {
			$this->job()->stop($this->user(), 0);
			$this->job()->start($this->user(), [$pair]);
		});
		$this->job()->start($this->user(), self::pictures(1));

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1, 2], $this->trashed);
		$this->assertSame(['done', [[1, ['trashed', 'trashed']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.12, DELETE-005.27
	public function testAPhotoStoppedTwiceTellsWhichOfItsFilesWentMeanwhile(): void {
		$this->rejectedFiles(1, 2);
		$pair = ['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0];
		$read = 0;
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function () use ($pair, &$read): void {
			$this->job()->stop($this->user(), 0);
			$this->job()->start($this->user(), [$pair]);
			$this->job()->stop($this->user(), 0);
			$read = self::runOf($this->job()->start($this->user(), self::pictures(3)))['answered'];
		});
		$this->job()->start($this->user(), self::pictures(2));
		$this->job()->step($this->user(), 0);
		$news = self::runOf($this->job()->status($this->user(), $read, false));

		$this->assertSame(['skipped', 'trashed'], array_column(self::answers($news), 1, 0)[1] ?? null);
		$this->assertNotContains(1, $this->trashed);
	}

	/** @return iterable<string, array{bool}> whether the second *Stop* comes while the first chunk is in flight */
	public static function secondStops(): iterable {
		yield 'in the chunk' => [true];
		yield 'after the chunk' => [false];
	}

	// spec: DELETE-005.12, DELETE-005.29
	#[DataProvider('secondStops')]
	public function testARunStoppedTwiceTellsTheFileThatWentAndTryAgainSendsTheRest(bool $inTheChunk): void {
		$this->rejectedFiles(1, 2);
		$pair = ['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0];
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function () use ($pair, $inTheChunk): void {
			$this->job()->stop($this->user(), 0);
			$this->job()->start($this->user(), [$pair]);
			if ($inTheChunk) {
				$this->job()->stop($this->user(), 0);
			}
		});
		$this->job()->start($this->user(), self::pictures(2));

		$this->job()->step($this->user(), 0);
		$run = self::runOf($this->job()->stop($this->user(), 0));

		$this->assertSame(['stopped', [[1, ['skipped', 'trashed']]]], [$run['state'], self::answers($run)]);
		$this->assertSame([2], $this->trashed);

		$this->job()->retry($this->user(), 0);
		$this->job()->step($this->user(), 10);
		$this->assertSame([2, 1], $this->trashed());
	}

	// spec: DELETE-005.12, DELETE-005.29
	public function testTryAgainAfterStopSendsAPhotoWhoseFirstTryAgainWasStopped(): void {
		$this->rejectedFiles(1);
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', onDelete: static fn () => throw new LockedException('IMG_1.JPG'));
		$this->job()->start($this->user(), self::pictures(1));
		$this->job()->step($this->user(), 10);
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG');
		$this->job()->retry($this->user(), 0);
		$this->assertSame('stopped', self::runOf($this->job()->stop($this->user(), 0))['state']);

		$this->assertSame('running', self::runOf($this->job()->retry($this->user(), 0))['state']);
		$this->job()->step($this->user(), 10);

		$this->assertSame([1], $this->trashed);
	}

	// spec: DELETE-005.14, DELETE-005.27
	public function testStopTakesBackAConfirmToDeleteForGoodThatWasNotSent(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', trashBin: false);
		$this->job()->start($this->user(), self::pictures(1));
		$this->job()->step($this->user(), 10);
		$this->job()->permanently($this->user(), [1], 0);
		$this->job()->stop($this->user(), 0);
		$this->assertSame('stopped', $this->current()['state']);
		$this->assertSame('running', self::runOf($this->job()->permanently($this->user(), [1], 0))['state']);

		$stored = (array)json_decode($this->runs->stored['alice'], true);
		$this->assertSame([1], $stored['permanent']);
		$stored['stop'] = true;
		$this->runs->stored['alice'] = json_encode($stored, JSON_THROW_ON_ERROR);
		$this->job()->start($this->user(), self::pictures(2));
		$this->assertSame([], ((array)json_decode($this->runs->stored['alice'], true))['permanent']);
		$this->job()->start($this->user(), self::pictures(1));
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([2], $this->trashed);
		$this->assertSame([[2, ['trashed']], [1, ['noTrashBin']]], self::answers($run));
	}

	// spec: DELETE-005.14, DELETE-005.27
	public function testStopTakesBackAConfirmToDeleteForGoodAlsoOnAPartlyMovedPhoto(): void {
		$this->rejectedFiles(1, 2);
		$this->nodes[2] = $this->file(2, 'IMG_1.CR3', trashBin: false, onDelete: static fn () => throw new LockedException('IMG_1.CR3'));
		$this->job()->start($this->user(), [['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0]]);
		$this->job()->step($this->user(), 10);
		$this->job()->permanently($this->user(), [2], 0);
		$this->assertSame([[1, ['trashed', 'locked']]], self::answers(self::runOf($this->job()->step($this->user(), 10))));
		$this->nodes[2] = $this->file(2, 'IMG_1.CR3', trashBin: false);

		$this->job()->retry($this->user(), 0);
		$this->job()->stop($this->user(), 0);
		$this->job()->retry($this->user(), 0);
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([[1, ['trashed', 'noTrashBin']]], self::answers($run));
		$this->assertSame([1], $this->trashed);
	}

	// spec: DELETE-005.13, DELETE-005.27
	public function testAPartlyMovedPhotoStopHeldBackKeepsWhatItsFilesAnswered(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', failure: new LockedException('IMG_2.JPG'));
		$this->job()->start($this->user(), [['files' => [['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2']]] + self::pictures(1)[0]]);
		$before = self::answers(self::runOf($this->job()->step($this->user(), 10)));
		$this->assertSame([[1, ['trashed', 'locked']]], $before);
		$stored = (array)json_decode($this->runs->stored['alice'], true);
		$this->runs->stored['alice'] = json_encode(['queued' => [1], 'stop' => true, 'end' => null] + $stored, JSON_THROW_ON_ERROR);

		$run = self::runOf($this->job()->start($this->user(), self::pictures(3)));

		$this->assertSame([[1, ['trashed', 'locked']]], self::answers($run));
	}

	/** @return iterable<string, array{string, string}> what holds photo 1 back in a stopped run, and the answer after the confirm */
	public static function confirmsAfterStop(): iterable {
		yield 'delete for good' => ['permanently', 'deleted'];
		yield 'try again' => ['retry', 'trashed'];
	}

	// spec: DELETE-005.12, DELETE-005.14, DELETE-005.29
	#[DataProvider('confirmsAfterStop')]
	public function testAConfirmAfterStopSendsOnlyThePhotoItNamesAndNoneThatStopHeldBack(string $confirm, string $after): void {
		$this->rejectedFiles(...range(1, 12));
		$this->nodes[1] = $confirm === 'permanently'
			? $this->file(1, 'IMG_1.JPG', size: 5000)
			: $this->file(1, 'IMG_1.JPG', onDelete: static fn () => throw new LockedException('IMG_1.JPG'));
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function (): void {
			$this->job()->stop($this->user(), 0);
		});
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));
		$this->assertSame('stopped', self::runOf($this->job()->step($this->user(), 10))['state']);
		if ($confirm === 'retry') {
			$this->nodes[1] = $this->file(1, 'IMG_1.JPG');
		}

		$confirm === 'permanently' ? $this->job()->permanently($this->user(), [1], 0) : $this->job()->retry($this->user(), 0);
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([...range(2, 10), 1], $this->trashed);
		$this->assertSame('done', $run['state']);
		$answers = array_column(self::answers($run), 1, 0);
		$this->assertSame([[$after], ['skipped'], ['skipped']], [$answers[1], $answers[11], $answers[12]]);
	}

	// spec: DELETE-005.33
	public function testProtectedOriginalsRefuseTheStartAndEndARunningRunFailed(): void {
		$this->rejectedFiles(1);
		$this->protectOriginals = 'yes';
		try {
			$this->job()->start($this->user(), self::pictures(1));
			$this->fail('A run started while the originals are protected');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->runs->stored);
		}
		$this->protectOriginals = null;
		$this->job()->start($this->user(), self::pictures(1));
		$this->protectOriginals = 'yes';

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([], $this->trashed);
		$this->assertSame(['failed', 'protected'], [$run['state'], $run['reason']]);
	}

	// spec: DELETE-005.44
	public function testATrashBinTurnedOffRefusesTheStart(): void {
		$this->rejectedFiles(1);
		$this->trashBinOn = false;

		$this->expectException(TrashBinDisabledException::class);
		$this->job()->start($this->user(), self::pictures(1));
	}

	// spec: DELETE-005.27
	public function testASecondDeleteJoinsTheRunningRunWithoutSendingAPictureTwice(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->job()->start($this->user(), self::pictures(1, 2));

		$run = self::runOf($this->job()->start($this->user(), self::pictures(2, 3)));
		$this->job()->step($this->user(), 10);

		$this->assertSame(['run-token-1', 3, [1, 2, 3]], [$run['id'], $run['total'], $run['queued'] ?? null]);
		$this->assertSame([1, 2, 3], $this->trashed);
	}

	// spec: DELETE-005.27, DELETE-005.45
	public function testAStayedPictureSentAgainUnderAnotherIdAnswersOnlyAsTheNewPicture(): void {
		$this->stayedFirstOfEleven();
		$again = self::pictures(1);
		$again[0]['id'] = 99;

		$joined = self::runOf($this->job()->start($this->user(), $again));
		$this->assertSame(range(2, 10), array_column(self::answers($this->current()), 0));
		$run = self::runOf($this->job()->step($this->user(), 10, $joined['answered']));

		$this->assertSame([...range(2, 11), 1], $this->trashed);
		$this->assertSame([11, 'done', [[11, ['trashed']], [99, ['trashed']]]], [$run['total'], $run['state'], self::answers($run)]);
		$this->assertSame([...range(2, 11), 99], array_column(self::answers($this->current()), 0));
	}

	// spec: DELETE-005.27, DELETE-005.45
	public function testAStayedPictureSentAgainUnderItsIdAnswersOnceWithItsLatestAnswer(): void {
		$this->stayedFirstOfEleven();

		$this->job()->start($this->user(), self::pictures(1));
		$this->assertSame(range(2, 10), array_column(self::answers($this->current()), 0));
		$this->job()->step($this->user(), 10);

		$this->assertSame([...range(2, 11), 1], array_column(self::answers($this->current()), 0));
		$this->assertSame([[11, ['trashed']], [1, ['trashed']]], self::answers($this->current(10)));
		$this->assertSame([11, 12], [$this->current()['total'], $this->current()['answered']]);
	}

	// spec: DELETE-005.53
	public function testALaterPartJoinsTheRunByItsIdAndAnswersItWithoutPictures(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->job()->start($this->user(), self::pictures(1, 2));

		$run = self::runOf($this->job()->add($this->user(), 'run-token-1', self::pictures(2, 3)));
		$this->job()->step($this->user(), 10);

		$this->assertSame(['id' => 'run-token-1', 'state' => 'running', 'total' => 3, 'answered' => 0, 'reason' => null, 'answers' => []], $run);
		$this->assertSame([1, 2, 3], $this->trashed);
		$this->assertSame(['done', 3], [$this->current()['state'], $this->current()['total']]);
	}

	// spec: DELETE-005.53
	public function testALaterPartOpensARunThatEndedDoneAgainInTheSameRun(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1));
		$this->job()->step($this->user(), 10);

		$run = self::runOf($this->job()->add($this->user(), 'run-token-1', self::pictures(2)));
		$this->job()->step($this->user(), 10);

		$this->assertSame(['run-token-1', 'running', 2], [$run['id'], $run['state'], $run['total']]);
		$this->assertSame([1, 2], $this->trashed);
		$this->assertSame(['run-token-1', 'done', 2], [$this->current()['id'], $this->current()['state'], $this->current()['answered']]);
	}

	// spec: DELETE-005.53
	public function testALaterPartKeepsAStop(): void {
		$this->rejectedFiles(...range(1, 12));
		$this->job()->start($this->user(), self::pictures(...range(1, 11)));
		$this->job()->step($this->user(), 0);
		$stored = (array)json_decode($this->runs->stored['alice'], true);
		$stored['lease'] = ['token' => 'other', 'until' => $this->clock()->now + 60];
		$this->runs->stored['alice'] = json_encode($stored, JSON_THROW_ON_ERROR);
		$this->job()->stop($this->user(), 0);

		$run = self::runOf($this->job()->add($this->user(), 'run-token-1', self::pictures(12)));

		$this->assertSame(['stopping', 12], [$run['state'], $run['total']]);
	}

	// spec: DELETE-005.53
	public function testAPartWhoseRunIsGoneStoresNothing(): void {
		$this->rejectedFiles(1, 2);
		try {
			$this->job()->add($this->user(), 'run-token-1', self::pictures(1));
			$this->fail('A part without its run was stored');
		} catch (RejectsRunGoneException) {
			$this->assertSame([], $this->runs->stored);
		}
		$this->job()->start($this->user(), self::pictures(1));
		$before = $this->runs->stored;

		$this->expectException(RejectsRunGoneException::class);
		try {
			$this->job()->add($this->user(), 'run-other', self::pictures(2));
		} finally {
			$this->assertSame($before, $this->runs->stored);
		}
	}

	/** A run of eleven pictures after its first chunk: picture 1 stayed (no longer rejected, then rejected again), 2–10 moved, 11 queued. */
	private function stayedFirstOfEleven(): void {
		$this->rejectedFiles(...range(1, 11));
		$this->job()->start($this->user(), self::pictures(...range(1, 11)));
		$this->flags()->rows[1] = new FileFlag(1, Flag::Picked, false, 100);
		$this->job()->step($this->user(), 0);
		$this->flags()->rows[1] = new FileFlag(1, Flag::Rejected, false, 100);
	}

	// spec: DELETE-005.46
	public function testAStartAfterAnEndedRunReplacesItAndDismissForgetsOnlyAnEndedRun(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1));
		$this->job()->step($this->user(), 10);

		$run = self::runOf($this->job()->start($this->user(), self::pictures(2)));
		$this->job()->dismiss($this->user());

		$this->assertSame(['run-token-3', 1], [$run['id'], $run['total']]);
		$this->assertSame('running', $this->current()['state']);
		$this->job()->step($this->user(), 10);
		$this->job()->dismiss($this->user());
		$this->assertNull($this->job()->status($this->user(), 0, false)['run']);
	}

	// spec: DELETE-005.46
	public function testTheStatusAnswersFromTheCursorAndInFullOnRequest(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));
		$this->job()->step($this->user(), 10);

		$this->assertSame([[2, ['trashed']]], self::answers($this->current(1)));
		$this->assertArrayNotHasKey('pictures', $this->current());
		$this->assertSame([self::pictures(1, 2), []], [$this->current(2, true)['pictures'] ?? null, $this->current(2, true)['queued'] ?? null]);
	}

	// spec: DELETE-005.14
	public function testAFileTheTrashBinWouldNotKeepWaitsForTheConfirmAndOnlyThenGoesForGood(): void {
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', size: 5000);
		$this->flags()->rows[1] = new FileFlag(1, Flag::Rejected, false, 100);
		$this->job()->start($this->user(), self::pictures(1));

		$asked = self::runOf($this->job()->step($this->user(), 10));
		$this->assertSame(['done', [[1, ['tooLarge']]]], [$asked['state'], self::answers($asked)]);
		$this->assertSame([], $this->trashed);
		$this->assertSame('done', self::runOf($this->job()->permanently($this->user(), [99], 1))['state']);
		$this->assertSame('running', self::runOf($this->job()->permanently($this->user(), [1], 1))['state']);
		$run = self::runOf($this->job()->step($this->user(), 10, 1));

		$this->assertSame([1], $this->trashed());
		$this->assertSame(['done', [[1, ['deleted']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.44
	public function testARunThatCannotBeReadIsLoggedAndForgotten(): void {
		$this->runs->stored['alice'] = json_encode(['version' => 99], JSON_THROW_ON_ERROR);

		$this->assertNull($this->job()->status($this->user(), 0, false)['run']);
		$this->assertSame([], $this->runs->stored());
	}

	/** @return array{id: int, folder: string, files: list<array{fileId: int, etag: string}>, bytes: int, keep: list<int>} RAW 1 whose JPEG 2 stays */
	private static function rawOfPair(): array {
		return ['id' => 1, 'folder' => 'P', 'files' => [['fileId' => 1, 'etag' => 'etag-1']], 'bytes' => 1, 'keep' => [2]];
	}

	// spec: DELETE-006.14
	public function testARawWhoseJpegIsGoneStaysAsTheOnlyFileOfItsPhoto(): void {
		$this->nodes[1] = $this->file(1, 'IMG.RAF', 'image/x-fuji-raf');
		$this->job()->start($this->user(), [self::rawOfPair()]);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([], $this->trashed);
		$this->assertSame(['done', [[1, ['decisionChanged']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-006.14
	public function testARawConfirmedForGoodStaysWhenItsJpegVanishedMeanwhile(): void {
		$this->nodes[1] = $this->file(1, 'IMG.RAF', 'image/x-fuji-raf', trashBin: false);
		$this->nodes[2] = $this->file(2, 'IMG.JPG');
		$this->job()->start($this->user(), [self::rawOfPair()]);
		$asked = self::runOf($this->job()->step($this->user(), 10));
		unset($this->nodes[2]);

		$this->job()->permanently($this->user(), [1], 0);
		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([[1, ['noTrashBin']]], self::answers($asked));
		$this->assertSame([], $this->trashed);
		$this->assertSame([1, ['decisionChanged']], array_slice(self::answers($run), -1)[0] ?? null);
	}

	// spec: DELETE-002.49
	public function testAChosenPhotoGoesWhateverItsFlagWhileTheFlagStaysAsItWas(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->flags()->rows[2] = new FileFlag(2, Flag::Picked, false, 100);
		unset($this->flags()->rows[3]);
		$this->job()->start($this->user(), [self::chosen(1, 'rejected'), self::chosen(2, 'picked'), self::chosen(3, 'unflagged')]);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1, 2, 3], $this->trashed);
		$this->assertSame([[1, ['trashed']], [2, ['trashed']], [3, ['trashed']]], self::answers($run));
	}

	/** @return iterable<string, array{?Flag, ?Flag, bool}> the row at the start, the row at the move and whether the photo goes */
	public static function flagsSetMeanwhile(): iterable {
		yield 'a reject rescued' => [Flag::Rejected, Flag::Unflagged, false];
		yield 'a reject rescued, its row cleaned up' => [Flag::Rejected, null, false];
		yield 'a reject without a row rescued' => [null, Flag::Unflagged, false];
		yield 'an undecided photo picked' => [null, Flag::Picked, false];
		yield 'a pick taken back' => [Flag::Picked, Flag::Unflagged, false];
		yield 'an undecided photo rejected' => [null, Flag::Rejected, true];
		yield 'an unflagged row cleaned up' => [Flag::Unflagged, null, true];
	}

	// spec: DELETE-002.49, DELETE-005.28
	#[DataProvider('flagsSetMeanwhile')]
	public function testAChosenPhotoDecidedAnewWhileItIsQueuedStays(?Flag $atStart, ?Flag $atMove, bool $goes): void {
		$this->rejectedFiles(1, 2);
		$this->setRow(1, $atStart);
		$this->job()->start($this->user(), [self::chosen(1, $atStart === null ? 'rejected' : $atStart->value), ...self::pictures(2)]);
		$this->setRow(1, $atMove);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame($goes, in_array(1, $this->trashed, true));
		$this->assertContains(2, $this->trashed);
		$this->assertSame([1, [$goes ? 'trashed' : 'decisionChanged']], self::answers($run)[0]);
	}

	// spec: DELETE-002.49, DELETE-005.53
	public function testAPhotoDecidedAnewBeforeItsPartArrivedStays(): void {
		$this->rejectedFiles(1, 2, 3);
		$run = self::runOf($this->job()->start($this->user(), [self::chosen(1, 'rejected')]));
		$this->setRow(2, Flag::Picked);
		$this->setRow(3, Flag::Unflagged);
		$this->job()->add($this->user(), $run['id'], [self::chosen(2, 'unflagged'), self::chosen(3, 'picked')]);

		$end = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1], $this->trashed);
		$this->assertSame([[1, ['trashed']], [2, ['decisionChanged']], [3, ['decisionChanged']]], self::answers($end));
	}

	// spec: DELETE-002.49
	public function testAChosenPhotoOfALaterPartIsHeldByItsFlagTooAndTryAgainKeepsTheCheck(): void {
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', failure: new \RuntimeException('disk'));
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG');
		$run = self::runOf($this->job()->start($this->user(), [self::chosen(1, 'unflagged')]));
		$this->job()->add($this->user(), $run['id'], [self::chosen(2, 'unflagged')]);
		$this->setRow(2, Flag::Picked);
		$first = self::runOf($this->job()->step($this->user(), 10));
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG');
		$this->setRow(1, Flag::Picked);

		$this->job()->retry($this->user(), 0);
		$again = self::runOf($this->job()->step($this->user(), 10, $first['answered']));

		$this->assertSame([[1, ['failed']], [2, ['decisionChanged']]], self::answers($first));
		$this->assertSame([[1, ['decisionChanged']]], self::answers($again));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-002.49
	public function testOnlyTheFilesOfTheConfirmedPicturesAreEverTouched(): void {
		$this->rejectedFiles(1, 2, 3, 4);
		$this->job()->start($this->user(), [self::chosen(1, 'rejected'), ...self::pictures(3)]);

		self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([3, 1], $this->trashed);
	}

	// spec: DELETE-002.49
	public function testAStartWithAFlagOrSubfoldersItCannotReadStoresNothing(): void {
		$one = self::pictures(1)[0];
		foreach ([['flag' => 'maybe'], ['flag' => null], ['flag' => 'rejected', 'keep' => [2]], ['subfolders' => ['RAW']], ['subfolders' => ['RAW', '']], ['subfolders' => 'RAW']] as $extra) {
			try {
				$this->job()->start($this->user(), [$one + $extra]);
				$this->fail('Stored a start with ' . json_encode($extra, JSON_THROW_ON_ERROR));
			} catch (InvalidRequestException) {
				$this->assertSame([], $this->runs->stored);
			}
		}
	}

	// spec: DELETE-002.49, DELETE-003.6
	public function testARawAcrossSubfoldersGoesOnlyWithTheSubfolderNamesOfItsPairing(): void {
		$inside = function (int $id, string $path): Folder {
			$folder = $this->createStub(Folder::class);
			$folder->method('getId')->willReturn($id);
			$folder->method('getPath')->willReturn($path);
			$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
			return $folder;
		};
		foreach ([1, 3] as $raw) {
			$this->nodes[$raw] = $this->file($raw, "IMG_$raw.RAF", 'image/x-fuji-raf', folder: $inside(11, '/alice/files/P/RAW'));
			$this->nodes[$raw + 1] = $this->file($raw + 1, "IMG_$raw.JPG", folder: $inside(12, '/alice/files/P/JPEG'));
		}
		$raw = static fn (int $id): array => ['id' => $id, 'folder' => 'P', 'files' => [['fileId' => $id, 'etag' => "etag-$id"]], 'bytes' => 1, 'keep' => [$id + 1]];
		$this->job()->start($this->user(), [$raw(1) + ['subfolders' => ['RAW', 'JPEG']], $raw(3)]);

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame([1], $this->trashed);
		$this->assertSame([[1, ['trashed']], [3, ['decisionChanged']]], self::answers($run));
	}

	// spec: DELETE-005.47
	public function testAWorkerWhoseChunkOutlastsTheLeaseKeepsTheRunAndItsAnswers(): void {
		$this->rejectedFiles(1, 2, 3);
		$second = null;
		foreach ([1, 2, 3] as $fileId) {
			$this->nodes[$fileId] = $this->file($fileId, "IMG_$fileId.JPG", seconds: 160, onDelete: function () use ($fileId, &$second): void {
				if ($fileId === 2) {
					$second = $this->job()->step($this->user(), 10);
				}
			});
		}
		$this->job()->start($this->user(), self::pictures(1, 2, 3));

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertNotNull($second);
		$this->assertSame(['running', 0], [self::runOf($second)['state'], self::runOf($second)['answered']]);
		$this->assertSame([1, 2, 3], $this->trashed);
		$this->assertSame(['done', [[1, ['trashed']], [2, ['trashed']], [3, ['trashed']]]], [$run['state'], self::answers($run)]);
	}

	// spec: DELETE-005.47
	public function testALeaseThatCannotBeRenewedIsLoggedAndTheAnswersStand(): void {
		$this->rejectedFiles(1, 2);
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', seconds: 160, onDelete: function (): void {
			$this->runs->savesLeft = 0;
		});
		$this->nodes[2] = $this->file(2, 'IMG_2.JPG', onDelete: function (): void {
			$this->runs->savesLeft = null;
		});
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Could not renew the lease of a trash run', $this->arrayHasKey('exception'));
		$this->job()->start($this->user(), self::pictures(1, 2));

		$run = self::runOf($this->job($logger)->step($this->user(), 10));

		$this->assertSame([[1, ['trashed']], [2, ['trashed']]], self::answers($run));
	}

	// spec: DELETE-005.47
	public function testAQuickChunkDoesNotSaveTheRunForEachPicture(): void {
		$this->rejectedFiles(1, 2, 3);
		$this->job()->start($this->user(), self::pictures(1, 2, 3));
		$this->runs->savesLeft = 2;

		$run = self::runOf($this->job()->step($this->user(), 10));

		$this->assertSame(['done', 3], [$run['state'], $run['answered']]);
	}

	public function testTheLockFitsCoresLockTableForTheLongestUserIdAndDiffersPerUser(): void {
		foreach (['1', '2'] as $end) {
			$user = $this->createStub(IUser::class);
			$user->method('getUID')->willReturn(str_repeat('a', 63) . $end);
			$this->job()->status($user, 0, false);
		}

		$this->assertCount(2, array_unique($this->runLocks->acquired));
		foreach ($this->runLocks->acquired as $key) {
			$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, strlen($key));
		}
	}
}
