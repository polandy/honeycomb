<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Folder;

use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\FolderSummary;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Folder\FolderDoneService;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Constants;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Marking a folder done and reopening it, with the counter (FOLDERS-006). */
final class FolderDoneServiceTest extends TestCase {
	use FakeFiles;
	use StatsFixture;

	private const int NOW = 1_772_407_800;

	private FakeFolderDoneStore $store;
	private FakeLibraryFiles $files;
	private FakeFolderSummaryStore $summaries;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFolderDoneStore();
		$this->files = new FakeLibraryFiles();
		$this->summaries = new FakeFolderSummaryStore();
	}

	#[\Override]
	protected function tearDown(): void {
		self::$statsNow = self::NOW;
	}

	private function service(string $settings = ''): FolderDoneService {
		$root = $this->rootWith([
			'/Photos' => $this->folder('/Photos', fileId: 10),
			'/ReadOnly' => $this->folder('/ReadOnly', fileId: 11, permissions: Constants::PERMISSION_READ),
			'/NoCreate' => $this->folder('/NoCreate', fileId: 12, permissions: Constants::PERMISSION_ALL & ~Constants::PERMISSION_CREATE),
			'/Locked' => $this->folder('/Locked', readable: false, fileId: 13),
			'/Shared' => $this->folder('/Shared', mountType: 'shared', fileId: 14),
			'/a.jpg' => $this->file(15, '/a.jpg'),
		]);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new FolderDoneService(new UserPhotos(new UserFolderResolver($root)), $this->store, $this->files, $this->summaries, $time, $this->stats($settings));
	}

	// spec: FOLDERS-006.1
	public function testMarksARateableFolderDone(): void {
		$done = $this->service()->mark($this->user(), 10, 412);

		$this->assertEquals(new FolderDone(10, 'alice', self::NOW, 412), $done);
		$this->assertEquals([10 => $done], $this->store->rows);
	}

	// spec: FOLDERS-006.2
	public function testMarkingAgainReplacesTheStatusOfTheEarlierUser(): void {
		$this->store->rows[10] = new FolderDone(10, 'bob', 5, 400);

		$this->service()->mark($this->user(), 10, 412);

		$this->assertEquals([10 => new FolderDone(10, 'alice', self::NOW, 412)], $this->store->rows);
	}

	// spec: FOLDERS-006.3
	public function testReopeningTwiceRemovesTheStatusAndIsNoError(): void {
		$this->store->rows[10] = new FolderDone(10, 'bob', 5, 400);

		$this->service()->reopen($this->user(), 10);
		$this->service()->reopen($this->user(), 10);

		$this->assertSame([], $this->store->rows());
	}

	// spec: FOLDERS-006.20
	public function testAMarkWithRawsKeptStoresWhenAndAPlainMarkClearsIt(): void {
		$kept = $this->service()->mark($this->user(), 10, 412, true);
		$this->assertEquals(new FolderDone(10, 'alice', self::NOW, 412, self::NOW), $kept);

		$this->service()->mark($this->user(), 10, 412);

		$this->assertEquals([10 => new FolderDone(10, 'alice', self::NOW, 412)], $this->store->rows);
	}

	// spec: FOLDERS-006.20
	public function testABatchMarkKeepsTheRawsOnlyOfTheFoldersThatSaySo(): void {
		$root = $this->rootWith([
			'/A' => $this->folder('/A', fileId: 20),
			'/B' => $this->folder('/B', fileId: 21),
		]);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$service = new FolderDoneService(new UserPhotos(new UserFolderResolver($root)), $this->store, $this->files, $this->summaries, $time, $this->stats(''));

		$service->markAll($this->user(), [['fileId' => 20, 'photos' => 3, 'rawsKept' => true], ['fileId' => 21, 'photos' => 4]]);

		$this->assertEquals([20 => new FolderDone(20, 'alice', self::NOW, 3, self::NOW), 21 => new FolderDone(21, 'alice', self::NOW, 4)], $this->store->rows);
	}

	// spec: FOLDERS-006.20
	public function testRawsKeptThatIsNoBooleanWritesNothing(): void {
		foreach (['yes', 1, []] as $rawsKept) {
			$this->assertSame(Reason::BadValue, ReasonOf::call(fn () => $this->service()->mark($this->user(), 10, 4, $rawsKept)));
			$this->assertSame(Reason::BadValue, ReasonOf::call(fn () => $this->service()->markAll($this->user(), [['fileId' => 10, 'photos' => 4, 'rawsKept' => $rawsKept]])));
		}

		$this->assertSame([], $this->store->rows);
	}

	// spec: FOLDERS-006.21
	public function testKeepingTheRawsOfADoneFolderKeepsItsMarkAndReopenClearsIt(): void {
		$this->store->rows[10] = new FolderDone(10, 'bob', 5, 400);

		$kept = $this->service()->keepRaws($this->user(), 10);

		$this->assertEquals(new FolderDone(10, 'bob', 5, 400, self::NOW), $kept);
		$this->assertEquals([10 => $kept], $this->store->rows);
		$this->service()->reopen($this->user(), 10);
		$this->assertSame([], $this->store->rows());
	}

	// spec: FOLDERS-006.21
	public function testKeepingTheRawsOfAFolderNotDoneIsAConflictAndWritesNothing(): void {
		$this->assertSame(Reason::Conflict, ReasonOf::call(fn () => $this->service()->keepRaws($this->user(), 10)));
		$this->expectException(FolderNotReadableException::class);
		try {
			$this->service()->keepRaws($this->user(), 11);
		} finally {
			$this->assertSame([], $this->store->rows);
		}
	}

	// spec: FOLDERS-006.4
	public function testAFolderThatIsNotRateableIsForbiddenForBothWrites(): void {
		foreach ([11, 12] as $fileId) {
			$this->store->rows[$fileId] = new FolderDone($fileId, 'bob', 5, 1);
		}
		foreach ([11, 12, 13] as $fileId) {
			$this->assertBothWritesThrow(FolderNotReadableException::class, $fileId);
		}

		$this->assertSame([11, 12], array_keys($this->store->rows));
		$this->assertSame([], $this->counted());
	}

	// spec: FOLDERS-006.5
	#[DataProvider('notOwnFolders')]
	public function testAnIdThatIsNoFolderOfTheOwnFilesIsNotFound(int $fileId): void {
		$this->store->rows[$fileId] = new FolderDone($fileId, 'bob', 5, 1);

		$this->assertBothWritesThrow(FolderNotFoundException::class, $fileId);

		$this->assertSame([$fileId], array_keys($this->store->rows));
		$this->assertSame([], $this->counted());
	}

	/** @return array<string, array{int}> */
	public static function notOwnFolders(): array {
		return ['missing' => [99], 'file' => [15], 'share' => [14]];
	}

	/** @param class-string<\Throwable> $exception */
	private function assertBothWritesThrow(string $exception, int $fileId): void {
		$thrown = [];
		foreach (['mark', 'reopen'] as $write) {
			try {
				$write === 'mark' ? $this->service()->mark($this->user(), $fileId, 3) : $this->service()->reopen($this->user(), $fileId);
			} catch (\Throwable $e) {
				$thrown[$write] = $e::class;
			}
		}
		$this->assertSame(['mark' => $exception, 'reopen' => $exception], $thrown);
	}

	// spec: FOLDERS-006.6
	#[DataProvider('malformedCounts')]
	public function testAMalformedCountIsABadRequestAndStoresNothing(mixed $photos): void {
		$this->expectException(InvalidRequestException::class);
		try {
			$this->service()->mark($this->user(), 10, $photos);
		} finally {
			$this->assertSame([], $this->store->rows);
			$this->assertSame([], $this->counted());
		}
	}

	/** @return array<string, array{mixed}> */
	public static function malformedCounts(): array {
		return ['missing' => [null], 'negative' => [-1], 'string' => ['12'], 'float' => [1.5], 'bool' => [true]];
	}

	// spec: FOLDERS-006.9
	public function testCountsEachMarkAndSubtractsNothingOnReopen(): void {
		$this->service()->mark($this->user(), 10, 1);
		$this->service()->mark($this->user(), 10, 2);
		$this->service()->reopen($this->user(), 10);

		$this->assertSame(['folders_done' => 2, 'pictures_decided' => 0], $this->counted());
	}

	// spec: FOLDERS-006.10
	public function testCountsNothingWithStatisticsOff(): void {
		$this->service('{"keepStatistics":false}')->mark($this->user(), 10, 1);

		$this->assertCount(1, $this->store->rows);
		$this->assertSame([], $this->counted());
	}

	// spec: FOLDERS-006.11
	public function testAFailedCountDoesNotFailTheMark(): void {
		$this->failCounting();

		$this->service()->mark($this->user(), 10, 1);

		$this->assertCount(1, $this->store->rows);
		$this->assertNotSame([], $this->statsWarnings);
	}

	/** Alice's decision rows of folder `$parent`: rejected, picked and unflagged pictures in a done series, a RAW member for each rejected one. */
	private function decide(int $parent, int $rejected, int $picked = 0, int $inDoneSeries = 0): void {
		foreach (['rejected' => $rejected, 'picked' => $picked] as $flag => $count) {
			for ($i = 0; $i < $count; $i++) {
				$this->files->decisions['alice'][] = ['parent' => $parent, 'name' => "$flag-$i.jpg", 'flag' => $flag, 'updatedAt' => 1, 'doneSeries' => false];
			}
		}
		for ($i = 0; $i < $rejected; $i++) {
			$this->files->decisions['alice'][] = ['parent' => $parent, 'name' => "rejected-$i.cr3", 'flag' => 'rejected', 'updatedAt' => 1, 'doneSeries' => false];
		}
		for ($i = 0; $i < $inDoneSeries; $i++) {
			$this->files->decisions['alice'][] = ['parent' => $parent, 'name' => "series-$i.jpg", 'flag' => null, 'updatedAt' => null, 'doneSeries' => true];
		}
	}

	private function summarise(int $fileId, int $photos): void {
		$this->summaries->rows[$fileId] = new FolderSummary($fileId, "e-$fileId", $photos, 0, 0, 0, null, null, null, 1);
	}

	/** @return array<string, int> Alice's counters of `$day`. */
	private function countedOn(string $day): array {
		return $this->statsStore()->rows['alice'][$day] ?? [];
	}

	// spec: STATS-001.99
	public function testMarkingDoneCountsTheUnflaggedPhotosOutsideDoneSeriesAsDecided(): void {
		$this->decide(10, rejected: 40, picked: 2, inDoneSeries: 3);

		$this->service()->mark($this->user(), 10, 120);

		$this->assertSame(['folders_done' => 1, 'pictures_decided' => 75], $this->counted());
	}

	// spec: STATS-001.99
	public function testReopeningSubtractsThemOnTheDayOfTheReopen(): void {
		$this->decide(10, rejected: 40, picked: 2);
		$this->summarise(10, 120);
		$this->service()->mark($this->user(), 10, 120);
		self::$statsNow = self::NOW + 86_400;
		$this->statsStore()->rows['alice']['2026-03-02'] = ['pictures_decided' => 100];

		$this->service()->reopen($this->user(), 10);
		$this->service()->reopen($this->user(), 10);

		$this->assertSame(['folders_done' => 1, 'pictures_decided' => 78], $this->countedOn('2026-03-01'));
		$this->assertSame(['pictures_decided' => 22], $this->countedOn('2026-03-02'));
	}

	// spec: STATS-001.99
	public function testReopeningLeavesTheNewPhotosOut(): void {
		$this->decide(10, rejected: 40, picked: 2);
		$this->summarise(10, 125);
		$this->store->rows[10] = new FolderDone(10, 'bob', 5, 120);
		$this->statsStore()->rows['alice']['2026-03-01'] = ['pictures_decided' => 100];

		$this->service()->reopen($this->user(), 10);

		$this->assertSame(['pictures_decided' => 22], $this->counted());
	}

	// spec: STATS-001.99
	public function testMarkingADoneFolderAgainCountsOnlyItsNewPhotos(): void {
		$this->decide(10, rejected: 40, picked: 2);
		$this->store->rows[10] = new FolderDone(10, 'bob', 5, 120);

		$this->service()->mark($this->user(), 10, 123);
		$this->service()->mark($this->user(), 10, 123);

		$this->assertSame(['folders_done' => 2, 'pictures_decided' => 3], $this->counted());
	}

	// spec: STATS-001.99
	#[DataProvider('foldersWithoutUnflagged')]
	public function testAFolderWithoutUnflaggedPhotosCountsNoDecision(int $photos, int $rejected): void {
		$this->decide(10, rejected: $rejected);
		$this->summarise(10, $photos);

		$this->service()->mark($this->user(), 10, $photos);
		$this->service()->reopen($this->user(), 10);

		$this->assertSame(['folders_done' => 1], $this->counted());
	}

	/** @return array<string, array{int, int}> */
	public static function foldersWithoutUnflagged(): array {
		return ['empty' => [0, 0], 'only rejected' => [5, 5]];
	}
}
