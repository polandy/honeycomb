<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJob;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJobGoneException;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJobRunningException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\Files\GenericFileException;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** @psalm-import-type View from OrphanedTrashJob */
final class OrphanedSidecarJobTest extends TestCase {
	use FakeTree;
	use OrphanedJobFixture;
	use RecordsAudit;

	#[\Override]
	protected function setUp(): void {
		$this->setUpJob();
	}

	/**
	 * The job of the status, failing without one.
	 * @param ?array{job: ?View} $status
	 * @return View
	 */
	private static function jobOf(?array $status): array {
		self::assertNotNull($status);
		self::assertNotNull($status['job']);
		return $status['job'];
	}

	/**
	 * The skipped sidecars of an ended job as file id and result.
	 * @param View $job
	 * @return list<array{int, string}>
	 */
	private static function skips(array $job): array {
		return array_map(static fn (array $each): array => [$each['fileId'], $each['result']], $job['skipped'] ?? []);
	}

	// spec: XMP-009.25
	public function testStartStoresTheConfirmedListAndMovesNothingYet(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);

		$status = $this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));

		$this->assertSame(['path' => '/P', 'state' => 'running', 'total' => 2, 'answered' => 0, 'trashed' => 0, 'freed' => 0], $status['job']);
		$this->assertSame([], $this->trashed);
		$this->assertSame($status, $this->job()->status($this->treeUser()));
	}

	// spec: XMP-009.25
	public function testASecondStartWhileOneRunsIsRefusedAndKeepsTheFirst(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));

		try {
			$this->job()->start($this->treeUser(), '/P', $this->confirmed(2));
			$this->fail('A second job started');
		} catch (OrphanedTrashJobRunningException) {
			$this->assertSame(1, self::jobOf($this->job()->status($this->treeUser()))['total']);
		}
	}

	// spec: XMP-009.25
	public function testAStartAfterAnEndedJobReplacesIt(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->job()->step($this->treeUser(), 10);

		$status = $this->job()->start($this->treeUser(), '/Q', $this->confirmed(2));

		$this->assertSame(['path' => '/Q', 'state' => 'running', 'total' => 1, 'answered' => 0, 'trashed' => 0, 'freed' => 0], $status['job']);
	}

	// spec: XMP-009.25
	public function testALaterPartAddsItsSidecarsToTheJobOfThePathOnce(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));

		$status = $this->job()->add($this->treeUser(), '/P', $this->confirmed(2, 3));
		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['path' => '/P', 'state' => 'running', 'total' => 3, 'answered' => 0, 'trashed' => 0, 'freed' => 0], $status['job']);
		$this->assertSame(['done', 3, 3], [$job['state'], $job['trashed'], count($this->trashed)]);
	}

	// spec: XMP-009.25
	public function testALaterPartOpensAJobThatEndedDoneAgainAndKeepsAStop(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp', 4 => '/P/d.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->job()->step($this->treeUser(), 10);

		$opened = self::jobOf($this->job()->add($this->treeUser(), '/P', $this->confirmed(2)));
		$this->job()->stop($this->treeUser());
		$stopped = self::jobOf($this->job()->add($this->treeUser(), '/P', $this->confirmed(3)));

		$this->assertSame(['running', 2, 1], [$opened['state'], $opened['total'], $opened['trashed']]);
		$this->assertSame(['stopped', 3], [$stopped['state'], $stopped['total']]);
	}

	// spec: XMP-009.25
	public function testAPartWithoutAJobOfItsPathStoresNothing(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		try {
			$this->job()->add($this->treeUser(), '/P', $this->confirmed(1));
			$this->fail('A part without its job was stored');
		} catch (OrphanedTrashJobGoneException) {
			$this->assertNull($this->job()->status($this->treeUser())['job']);
		}
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));

		$this->expectException(OrphanedTrashJobGoneException::class);
		try {
			$this->job()->add($this->treeUser(), '/Q', $this->confirmed(2));
		} finally {
			$this->assertSame(1, self::jobOf($this->job()->status($this->treeUser()))['total']);
		}
	}

	/** @return array<string, array{mixed}> */
	public static function malformed(): array {
		return [
			'empty' => [[]],
			'not a list' => [['a' => ['fileId' => 1, 'etag' => 'e', 'path' => '/a.xmp', 'size' => 1]]],
			'no etag' => [[['fileId' => 1, 'path' => '/a.xmp', 'size' => 1]]],
			'no path' => [[['fileId' => 1, 'etag' => 'e', 'size' => 1]]],
			'negative size' => [[['fileId' => 1, 'etag' => 'e', 'path' => '/a.xmp', 'size' => -1]]],
			'twice' => [[['fileId' => 1, 'etag' => 'e', 'path' => '/a.xmp', 'size' => 1], ['fileId' => 1, 'etag' => 'e', 'path' => '/a.xmp', 'size' => 1]]],
		];
	}

	// spec: XMP-009.25
	#[\PHPUnit\Framework\Attributes\DataProvider('malformed')]
	public function testAMalformedListStoresNothing(mixed $sidecars): void {
		self::assertIsArray($sidecars);
		$this->expectException(InvalidRequestException::class);
		try {
			$this->job()->start($this->treeUser(), '/P', $sidecars);
		} finally {
			$this->assertSame([], $this->jobStore->stored);
		}
	}

	// spec: XMP-009.25
	public function testTooManySidecarsStoreNothing(): void {
		$sidecars = array_map(static fn (int $id): array => ['fileId' => $id, 'etag' => 'e', 'path' => "/$id.xmp", 'size' => 1], range(1, OrphanedSidecarJob::MOST + 1));

		$this->expectExceptionObject(InvalidRequestException::because(\OCA\Honeycomb\Domain\Reason::TooMany, 'At most 50000 sidecars'));
		$this->job()->start($this->treeUser(), '/P', $sidecars);
	}

	// spec: XMP-009.25, XMP-009.17
	public function testProtectedOriginalsOrAnOffTrashBinRefuseTheStart(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->originalsProtected = true;
		try {
			$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
			$this->fail('The start went through protected originals');
		} catch (OriginalsProtectedException) {
		}
		$this->originalsProtected = false;
		$this->trashBinOn = false;

		$this->expectException(TrashBinDisabledException::class);
		try {
			$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		} finally {
			$this->assertSame([], $this->jobStore->stored);
		}
	}

	// spec: XMP-009.26
	public function testAStepMovesEveryChunkAndEndsDoneWithTheReport(): void {
		$files = [];
		foreach (range(1, OrphanedSidecarJob::CHUNK + 5) as $id) {
			$files[$id] = "/P/o$id.xmp";
		}
		$this->addFiles($files);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(...array_keys($files)));

		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['done', 25, 25, 25], [$job['state'], $job['answered'], $job['trashed'], count($this->trashed)]);
		$this->assertSame([[], []], [$job['skipped'] ?? null, $job['left'] ?? null]);
		$this->assertSame(array_sum(array_map(static fn (int $id): int => 100 * $id, array_keys($files))), $job['freed']);
		$this->assertSame(1 + 2 + 1, $this->jobStore->saves, 'start, one save per chunk, no release after the end');
	}

	// spec: XMP-009.26, XMP-009.29
	public function testEachSidecarIsCheckedAgainRightBeforeItsMove(): void {
		$this->addFiles([1 => '/P/gone.xmp', 2 => '/P/changed.xmp', 3 => '/P/IMG.CR2.xmp', 4 => '/P/ok.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2, 3, 4));
		unset($this->files[1]);
		$this->addFilesLater([9 => '/P/IMG.CR2']);
		$this->jobStore->stored['alice'] = str_replace('"etag-2"', '"etag-old"', $this->jobStore->stored['alice']);

		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame('done', $job['state']);
		$this->assertSame([[1, 'notFound'], [2, 'changed'], [3, 'notOrphaned']], self::skips($job));
		$this->assertSame([4], $this->trashed);
	}

	// spec: XMP-009.26
	public function testAStorageErrorMidChunkAnswersThatSidecarFailedAndTheOthersMove(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp']);
		$this->deleteFailures[2] = new GenericFileException('disk gone');
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2, 3));

		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame([[2, 'failed']], self::skips($job));
		$this->assertSame([1, 3], $this->trashed);
	}

	// spec: XMP-009.26
	public function testAnUnexpectedFailureAnswersItsChunkFailedIsLoggedAndTheJobGoesOn(): void {
		$files = [];
		foreach (range(1, OrphanedSidecarJob::CHUNK + 1) as $id) {
			$files[$id] = "/P/o$id.xmp";
		}
		$this->addFiles($files);
		$this->deleteFailures[1] = new \RuntimeException('bug');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A chunk of the orphaned-sidecar trash job failed', $this->callback(static fn (array $context): bool => $context['exception'] instanceof \RuntimeException));
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(...array_keys($files)));

		$job = self::jobOf($this->job($logger)->step($this->treeUser(), 10));

		$this->assertSame('done', $job['state']);
		$this->assertCount(OrphanedSidecarJob::CHUNK, $job['skipped'] ?? []);
		$this->assertSame(['failed'], array_values(array_unique(array_column($job['skipped'] ?? [], 'result'))));
		$this->assertSame([OrphanedSidecarJob::CHUNK + 1], $this->trashed);
	}

	// spec: XMP-009.26
	public function testAStepEndsAfterTheChunkThatPassedItsTimeAndANewProcessGoesOnFromTheSavedState(): void {
		$files = [];
		foreach (range(1, 2 * OrphanedSidecarJob::CHUNK) as $id) {
			$files[$id] = "/P/o$id.xmp";
		}
		$this->addFiles($files);
		$this->afterDelete[3] = function (): void {
			$this->jobClock->now += 10;
		};
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(...array_keys($files)));

		$first = self::jobOf($this->job()->step($this->treeUser(), 10));
		$second = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['running', OrphanedSidecarJob::CHUNK], [$first['state'], $first['answered']]);
		$this->assertSame(['done', 2 * OrphanedSidecarJob::CHUNK], [$second['state'], $second['trashed']]);
		$this->assertSame(array_keys($files), $this->trashed, 'each sidecar moved once, in order');
	}

	// spec: XMP-009.27
	public function testAJobAWorkerHoldsIsLeftAloneUntilItsLeaseRunsOut(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));
		$this->jobStore->stored['alice'] = str_replace('"lease":null', '"lease":{"token":"dead-worker","until":' . ($this->jobClock->now + OrphanedSidecarJob::LEASE_SECONDS) . '}', $this->jobStore->stored['alice']);

		$busy = self::jobOf($this->job()->step($this->treeUser(), 10));
		$this->jobClock->now += OrphanedSidecarJob::LEASE_SECONDS;
		$resumed = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['running', 0], [$busy['state'], $busy['answered']]);
		$this->assertSame(['done', 2], [$resumed['state'], $resumed['trashed']]);
	}

	// spec: XMP-009.27
	public function testASecondWorkerWhileOneRunsMovesNothing(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));
		$second = null;
		$this->afterDelete[1] = function () use (&$second): void {
			$second = $this->job()->step($this->treeUser(), 10);
		};

		$first = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['done', 2], [$first['state'], $first['trashed']]);
		$this->assertSame(['running', 0], [self::jobOf($second)['state'], self::jobOf($second)['answered']]);
		$this->assertSame([1, 2], $this->trashed);
	}

	// spec: XMP-009.28
	public function testStopEndsAnIdleJobAtOnceWithTheRestLeft(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));

		$job = self::jobOf($this->job()->stop($this->treeUser()));
		$after = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['stopped', 0], [$job['state'], $job['answered']]);
		$this->assertSame([1, 2], array_column($job['left'] ?? [], 'fileId'));
		$this->assertSame('stopped', $after['state']);
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.28
	public function testStopWhileAWorkerRunsEndsTheJobAfterItsChunk(): void {
		$files = [];
		foreach (range(1, 2 * OrphanedSidecarJob::CHUNK) as $id) {
			$files[$id] = "/P/o$id.xmp";
		}
		$this->addFiles($files);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(...array_keys($files)));
		$stopping = null;
		$this->afterDelete[1] = function () use (&$stopping): void {
			$stopping = $this->job()->stop($this->treeUser());
		};

		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame('stopping', self::jobOf($stopping)['state']);
		$this->assertSame(['stopped', OrphanedSidecarJob::CHUNK, OrphanedSidecarJob::CHUNK], [$job['state'], $job['trashed'], count($job['left'] ?? [])]);
	}

	// spec: XMP-009.30
	public function testProtectedOriginalsTurnedOnMidJobEndItFailedAtTheNextStepAndMoveNothingMore(): void {
		$files = [];
		foreach (range(1, OrphanedSidecarJob::CHUNK + 1) as $id) {
			$files[$id] = "/P/o$id.xmp";
		}
		$this->addFiles($files);
		$this->afterDelete[OrphanedSidecarJob::CHUNK] = function (): void {
			$this->originalsProtected = true;
			$this->jobClock->now += 10;
		};
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(...array_keys($files)));
		$this->job()->step($this->treeUser(), 10);

		$job = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['failed', 'protected', OrphanedSidecarJob::CHUNK, 1], [$job['state'], $job['reason'] ?? null, $job['trashed'], count($job['left'] ?? [])]);
		$this->assertCount(OrphanedSidecarJob::CHUNK, $this->trashed);
	}

	// spec: XMP-009.29
	public function testDismissForgetsAnEndedJobButNotARunningOne(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));

		$this->job()->dismiss($this->treeUser());
		$running = $this->job()->status($this->treeUser());
		$this->job()->step($this->treeUser(), 10);
		$this->job()->dismiss($this->treeUser());

		$this->assertSame('running', self::jobOf($running)['state']);
		$this->assertSame(['job' => null], $this->job()->status($this->treeUser()));
	}

	// spec: XMP-009.27
	public function testAStoredJobThatCannotBeReadIsLoggedAndForgotten(): void {
		$this->jobStore->stored['alice'] = '{"version": 99}';
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('Forgot an orphaned-sidecar trash job that could not be read', $this->anything());

		$this->assertSame(['job' => null], $this->job($logger)->status($this->treeUser()));
		$this->assertSame([], $this->jobStore->stored());
	}

	// spec: XMP-009.27
	public function testAStatusWhileAWorkerRewritesTheJobReadsItWholeAndKeepsIt(): void {
		$this->addFiles([1 => '/P/o1.xmp', 2 => '/P/o2.xmp', 3 => '/P/o3.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2, 3));
		$stored = $this->jobStore->stored;
		$this->jobStore->tornWithout = $this->jobLocks;

		$this->assertSame(3, self::jobOf($this->job()->status($this->treeUser()))['total']);
		$this->assertSame($stored, $this->jobStore->stored);
	}

	// spec: XMP-009.26
	public function testTheStatusAStepAnswersIsReadWholeUnderTheLock(): void {
		$this->addFiles([1 => '/P/o1.xmp', 2 => '/P/o2.xmp', 3 => '/P/o3.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2, 3));
		$this->jobStore->tornWithout = $this->jobLocks;

		$this->assertSame('done', self::jobOf($this->job()->step($this->treeUser(), 10))['state']);
		$this->assertArrayHasKey('alice', $this->jobStore->stored);
	}

	// spec: XMP-009.27
	public function testAWorkerWhoseChunkOutlastsTheLeaseKeepsTheJobAndItsAnswers(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2, 3));
		$second = null;
		foreach ([1, 2, 3] as $fileId) {
			$this->afterDelete[$fileId] = function () use ($fileId, &$second): void {
				$this->jobClock->now += 160;
				if ($fileId === 2) {
					$second = $this->job()->step($this->treeUser(), 10);
				}
			};
		}

		$first = self::jobOf($this->job()->step($this->treeUser(), 10));

		$this->assertSame(['running', 0], [self::jobOf($second)['state'], self::jobOf($second)['answered']]);
		$this->assertSame(['done', 3, []], [$first['state'], $first['trashed'], self::skips($first)]);
		$this->assertSame([1, 2, 3], $this->trashed);
	}

	public function testTheLockFitsCoresLockTableForTheLongestUserIdAndDiffersPerUser(): void {
		foreach (['1', '2'] as $end) {
			$user = $this->createStub(IUser::class);
			$user->method('getUID')->willReturn(str_repeat('a', 63) . $end);
			$this->job()->status($user);
		}

		$this->assertCount(2, array_unique($this->jobLocks->acquired));
		foreach ($this->jobLocks->acquired as $key) {
			$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, strlen($key));
		}
	}
}
