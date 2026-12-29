<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\SelectionFolders\ReadAheadStates;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The reading ahead and the scan after it, on recorded reads (SELFOLDERS-002.29 to 002.34, ADR 0131). */
final class ReadAheadTest extends TestCase {
	use FakeUserConfigValues;

	private const string TRIP = '/Trips/2019/2019-07 Sardinien';
	/** The start of the SHA-256 of `anna` ends it. */
	private const string LOCK = 'honeycomb/selection-read-ahead/55579b557896d0ce1764c47fed644f9b';
	private const int BUDGET = 60;

	private FakeCandidateFolders $candidates;
	private FakeScanListing $listing;
	private FakePhotoReader $reader;
	private FakeReadAheadStore $ahead;
	private FakeScanStore $scans;
	private FakeUserWork $work;
	private FakeLockingProvider $locks;
	private LoggerInterface $logger;
	private int $now = 10_000;
	/** Seconds each look at the clock takes. */
	private int $tick = 0;
	private int $scanIds = 0;

	#[\Override]
	protected function setUp(): void {
		$this->candidates = new FakeCandidateFolders([100 => self::TRIP . '/Selektion']);
		$this->listing = new FakeScanListing();
		$this->reader = new FakePhotoReader();
		$this->ahead = new FakeReadAheadStore();
		$this->scans = new FakeScanStore($this->ahead);
		$this->work = new FakeUserWork();
		$this->locks = new FakeLockingProvider();
		$this->logger = $this->createStub(LoggerInterface::class);
		$this->listing->folders = [100 => self::TRIP . '/Selektion'];
		$this->listing->addLibrary(5, '/Archive/IMG_5.jpg', 'h5');
		$this->listing->addLibrary(20, '/Trips/2018/IMG_20.jpg', 'h20');
		$this->listing->addLibrary(30, self::TRIP . '/Day 1/IMG_30.jpg', 'h30', ids: new DocumentIds(['did:30']), pixel: 'p30');
		$this->listing->addLibrary(31, self::TRIP . '/Day 2/IMG_31.jpg', 'h31');
		$this->listing->addCopy(100, 40, self::TRIP . '/Selektion/IMG_30.jpg', 'resaved', ids: new DocumentIds([], ['did:30']), pixel: 'p30');
		$this->listing->addCopy(100, 41, self::TRIP . '/Selektion/IMG_31.jpg', 'h31');
		$this->listing->addCopy(100, 42, self::TRIP . '/Selektion/renamed.jpg', 'lonely');
	}

	private function user(string $userId = 'anna'): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($userId);
		return $user;
	}

	private function time(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now += $this->tick);
		return $time;
	}

	private function readAhead(int $blockFiles = 5_000, int $maxHeld = 1_000, int $maxFiles = 1_000): ReadAhead {
		return new ReadAhead($this->candidates, $this->listing, $this->reader, $this->scans, $this->ahead, new ReadAheadStates($this->userConfig()), new FakeVisualHashStore(), $this->work, $this->locks, $this->time(), $this->logger, $blockFiles, $maxHeld, $maxFiles);
	}

	/** @return array<int, array{?string, list<int>, ?string}> the rule, the originals and the pixels of each copy after a scan to its end */
	private function scan(?FakeScanStore $store = null, int $chunk = 100): array {
		$store ??= $this->scans;
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'scan' . ++$this->scanIds);
		$service = new ScanService($store, $this->listing, $this->reader, $this->time(), $random, new FakeVisualHashStore(), $chunk);
		$status = $service->start($this->user(), [100]);
		while (!$status['done']) {
			$status = $service->run($this->user(), $status['scanId']);
		}
		$found = [];
		foreach ($store->pairs('anna') as $pair) {
			$found[$pair->copyId] = [$pair->rule?->value, $pair->originals, $pair->pixels];
		}
		ksort($found);
		return $found;
	}

	private function forgetReads(): void {
		$this->reader->reads = [];
		$this->reader->pixelReads = [];
	}

	private function changeLibrary(int $fileId, string $etag, int $size = 10): void {
		$row = $this->listing->library[$fileId];
		$this->listing->library[$fileId] = FileRow::listed($fileId, FileRow::LIBRARY, $fileId, null, $row->path, $size, $etag, FileRow::RENDERED);
	}

	// spec: SELFOLDERS-002.29
	public function testTheCopiesAreReadFirstThenTheLibraryOutwardLevelByLevel(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([40, 41, 42, 30, 31, 20, 5], $this->reader->reads);
		$this->assertSame([[100]], $this->listing->excludedCalls);
	}

	// spec: SELFOLDERS-002.29
	public function testALibraryPhotoIsHashedOnlyWhenACopyHasItsSize(): void {
		$this->changeLibrary(5, 'e5', 11);
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertNull($this->ahead->all('anna')[5]->contentHash);
		$this->assertSame('h20', $this->ahead->all('anna')[20]->contentHash);
		$this->assertSame('resaved', $this->ahead->all('anna')[40]->contentHash);
	}

	// spec: SELFOLDERS-002.30
	public function testAScanAfterItReadsNoFileAndFindsTheSameMatches(): void {
		$without = $this->scan(new FakeScanStore());
		$this->assertSame([40 => ['document-id', [30], 'equal'], 41 => ['content-hash', [31], null], 42 => [null, [], null]], $without);
		$this->forgetReads();
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([40, 30], $this->reader->pixelReads);
		$this->forgetReads();

		$this->assertSame($without, $this->scan());
		$this->assertSame([[], []], [$this->reader->reads, $this->reader->pixelReads]);
	}

	// spec: SELFOLDERS-002.30
	public function testAScanBegunBeforeTheReadingAheadTakesWhatItReadMeanwhile(): void {
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn('scan1');
		$service = new ScanService($this->scans, $this->listing, $this->reader, $this->time(), $random, new FakeVisualHashStore(), 1);
		$status = $service->start($this->user(), [100]);
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->forgetReads();
		while (!$status['done']) {
			$status = $service->run($this->user(), 'scan1');
		}

		$this->assertSame([[], []], [$this->reader->reads, $this->reader->pixelReads]);
		$this->assertSame(['documentId' => 1, 'contentHash' => 1, 'exif' => 0, 'left' => 1], $status['counts']);
	}

	// spec: SELFOLDERS-002.30
	public function testAScanReadsOnlyWhatIsMissing(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->forgetReads();
		$this->changeLibrary(31, 'changed');
		$this->scan();

		$this->assertSame([31], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.30
	public function testAScanHashesAPhotoThatWasReadBeforeAnyCopyHadItsSize(): void {
		$this->listing->folders[200] = '/Trips/2018/best shots';
		$this->changeLibrary(20, 'e20', 77);
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->listing->addCopy(100, 43, self::TRIP . '/Selektion/IMG_20.jpg', 'h20');
		$this->listing->copies[43] = FileRow::listed(43, FileRow::COPY, 43, 100, self::TRIP . '/Selektion/IMG_20.jpg', 77, 'e43', FileRow::RENDERED);
		$this->forgetReads();

		$this->assertSame(['content-hash', [20], null], $this->scan()[43]);
		$this->assertSame([43, 20], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.32
	public function testAChangedEtagIsReadAgainAnUnchangedOneNotAndADeletedFileIsDropped(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->forgetReads();
		$this->changeLibrary(20, 'changed');
		$this->listing->addLibrary(21, '/Trips/2018/IMG_21.jpg', 'h21');
		unset($this->listing->library[5]);
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([20, 21], $this->reader->reads);
		$this->assertSame([], $this->reader->pixelReads);
		$this->assertSame('changed', $this->ahead->all('anna')[20]->etag);
		$this->assertArrayNotHasKey(5, $this->ahead->all('anna'));
	}

	// spec: SELFOLDERS-002.32
	public function testAFileAScanReadIsNotReadAhead(): void {
		$this->scan();
		$this->forgetReads();
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([[], []], [$this->reader->reads, $this->reader->pixelReads]);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.31, SELFOLDERS-002.34
	public function testItStopsAtItsBudgetAndGoesOnFromThere(): void {
		$this->tick = 10;
		$this->readAhead()->run($this->user(), 40);
		$first = $this->reader->reads;
		$this->tick = 0;

		$this->assertSame([40, 41, 42, 30], $first);
		$this->assertSame(['done' => 4, 'total' => 7], $this->readAhead()->progress($this->user()));
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([40, 41, 42, 30, 31, 20, 5], $this->reader->reads);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.31
	public function testARunWhoseTimeTheListingUsedUpStillReadsOneFile(): void {
		$this->readAhead()->run($this->user(), 0);

		$this->assertSame([40], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.31
	public function testItGivesWayToAWorkingRunBeforeItsFirstFileAndBetweenBatches(): void {
		$this->work->quietFor = 0;
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([0, []], [$this->candidates->listed, $this->reader->reads]);

		for ($id = 500; $id < 500 + ReadAhead::BATCH; $id++) {
			$this->listing->addLibrary($id, "/Archive/IMG_$id.jpg", "h$id");
		}
		$this->work->quietFor = 1;
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertCount(ReadAhead::BATCH, $this->reader->reads);
		$this->assertSame($this->reader->reads, array_keys($this->ahead->all('anna')));
		$this->assertSame(['done' => ReadAhead::BATCH, 'total' => 7 + ReadAhead::BATCH], $this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.31
	public function testASecondRunBesideItReadsNothingAndTheLockIsReleased(): void {
		$this->locks->held[self::LOCK] = 1;
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([], $this->reader->reads);

		$this->locks->held = [];
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([self::LOCK], $this->locks->released);
	}

	// spec: SELFOLDERS-002.31
	public function testItsLockFitsCoresLockTableForTheLongestUserIdAndDiffersPerUser(): void {
		$this->readAhead()->run($this->user(str_repeat('a', 63) . '1'), self::BUDGET);
		$this->readAhead()->run($this->user(str_repeat('a', 63) . '2'), self::BUDGET);

		$this->assertCount(2, array_unique($this->locks->released));
		$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, max(0, ...array_map(strlen(...), $this->locks->released)));
	}

	// spec: SELFOLDERS-002.32
	public function testAnUnreadableFileNeitherStopsItNorIsTriedAgainUntilItChanges(): void {
		$this->reader->unreadable = [30];
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([40, 41, 42, 30, 31, 20, 5], $this->reader->reads);
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertCount(7, $this->reader->reads);
		$this->assertNull($this->readAhead()->progress($this->user()));

		$this->reader->unreadable = [];
		$this->forgetReads();
		$this->assertSame(['document-id', [30], 'equal'], $this->scan()[40]);
		$this->assertSame([30], $this->reader->reads);
	}

	/** A library photo a scan read before any copy had its size, and a new copy of that size. */
	private function readBeforeItsSizeCounted(): void {
		$this->changeLibrary(30, 'e30', 77);
		$this->assertSame(['document-id', [30], 'equal'], $this->scan()[40]);
		$this->listing->addCopy(100, 43, self::TRIP . '/Selektion/IMG_43.jpg', 'h30');
		$this->listing->copies[43] = FileRow::listed(43, FileRow::COPY, 43, 100, self::TRIP . '/Selektion/IMG_43.jpg', 77, 'e43', FileRow::RENDERED);
		$this->reader->unhashable = [30];
		$this->forgetReads();
	}

	// spec: SELFOLDERS-002.32
	public function testAScanWhoseLateHashFailsKeepsTheIdsReadAndTriesItOnce(): void {
		$this->readBeforeItsSizeCounted();

		$found = $this->scan(chunk: 1);
		$this->assertSame(['document-id', [30], 'equal'], $found[40]);
		$this->assertSame([null, [], null], $found[43]);
		$this->assertSame([43, 30], $this->reader->reads);
		$this->assertSame($found, $this->scan(chunk: 1));
		$this->assertSame([43, 30], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.32
	public function testALateHashThatFailsIsTriedAheadOnceAndTheScanTriesItItself(): void {
		$this->readBeforeItsSizeCounted();
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([43, 30], $this->reader->reads);
		$this->assertEquals(new DocumentIds(['did:30']), $this->ahead->all('anna')[30]->documentIds);
		$this->assertNull($this->readAhead()->progress($this->user()));

		$this->reader->unhashable = [];
		$this->forgetReads();
		$found = $this->scan();
		$this->assertSame([['document-id', [30], 'equal'], ['content-hash', [30], null]], [$found[40], $found[43]]);
		$this->assertSame([30], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.32
	public function testAFileWithoutAnEtagDoesNotKeepItGoing(): void {
		$this->changeLibrary(5, '');
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertNotContains(5, $this->reader->reads);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	/** Runs the reading ahead until the photo being decoded ends the process. */
	private function runUntilKilled(): void {
		try {
			$this->readAhead()->run($this->user(), self::BUDGET);
			$this->fail('No photo ended the process');
		} catch (KilledProcess) {
			$this->locks->held = [];
		}
	}

	// spec: SELFOLDERS-002.46
	public function testAPhotoThatEndsTheProcessIsSkippedByTheNextRun(): void {
		$this->reader->killing = [30];
		$this->runUntilKilled();
		$this->assertSame([40, 30], $this->reader->pixelReads);
		$this->assertSame('p30', $this->ahead->all('anna')[40]->pixelHash);
		$this->assertTrue($this->ahead->all('anna')[30]->isPixelTryOpen());

		$this->forgetReads();
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([[], []], [$this->reader->reads, $this->reader->pixelReads]);
		$this->assertEquals([true, false, null], [$this->ahead->all('anna')[30]->hasPixelHash(), $this->ahead->all('anna')[30]->isPixelTryOpen(), $this->ahead->all('anna')[30]->pixelHash]);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.46
	public function testAScanTriesAPhotoItselfThatEndedTheReadingAhead(): void {
		$this->reader->killing = [30];
		$this->runUntilKilled();
		$this->reader->killing = [];
		$this->forgetReads();

		$this->assertSame(['document-id', [30], 'equal'], $this->scan()[40]);
		$this->assertSame([30], $this->reader->pixelReads);
	}

	// spec: SELFOLDERS-002.46
	public function testAPhotoThatEndedAScanIsLeftToTheScanAndNamedOnce(): void {
		$this->reader->killing = [30];
		try {
			$this->scan();
			$this->fail('No photo ended the process');
		} catch (KilledProcess) {
			$this->forgetReads();
		}
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertSame([[], []], [$this->reader->pixelReads(), $this->reader->closed()]);
		$this->assertNull($this->readAhead()->progress($this->user()));

		$this->assertSame(['document-id', [30], 'not-comparable'], $this->scan()[40]);

		$this->assertSame([[], [30]], [$this->reader->pixelReads(), $this->reader->closed()]);
	}

	// spec: SELFOLDERS-002.47
	public function testHashesOfAnEarlierFormatAreTakenAgainInSmallStepsWithoutAnyChange(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertNull($this->readAhead()->progress($this->user()));
		// As the update finds it: the tables answer the earlier hashes as missing, the state is complete.
		$this->ahead->rows['anna'] = array_map(static fn (FileRow $row): FileRow => $row->withPixelHash(null)->withoutMissingPixels(), $this->ahead->all('anna'));
		$this->userValues['anna']['selection_read_ahead'] = json_encode(['done' => 7, 'total' => 7, 'complete' => true, 'nextAt' => $this->now, 'tooLarge' => false], JSON_THROW_ON_ERROR);
		$this->forgetReads();

		$this->assertNotNull($this->readAhead()->dueSince('anna'));
		$this->readAhead()->run($this->user(), 0);
		$this->assertSame([40], $this->reader->pixelReads());
		$this->assertSame(['done' => 6, 'total' => 7], $this->readAhead()->progress($this->user()));
		$this->readAhead()->run($this->user(), 0);
		$this->assertSame([40, 30], $this->reader->pixelReads());
		$this->assertNull($this->readAhead()->progress($this->user()));
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([[40, 30], []], [$this->reader->pixelReads(), $this->reader->reads()]);
	}

	// spec: SELFOLDERS-002.33
	public function testOneUsersFilesAreNeverUsedForAnother(): void {
		$this->readAhead()->run($this->user('bert'), self::BUDGET);
		$this->forgetReads();
		$this->assertSame([], $this->ahead->all('anna'));
		$this->scan();

		$this->assertContains(30, $this->reader->reads);
	}

	// spec: SELFOLDERS-002.31, SELFOLDERS-002.34
	public function testAUserWithoutCandidatesIsOnlyLookedAtOnceAnHour(): void {
		$this->candidates->paths = [];
		$this->assertNull($this->readAhead()->progress($this->user()));
		$this->assertSame(0, $this->readAhead()->dueSince('anna'));
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([[], []], [$this->reader->reads, $this->listing->excludedCalls]);
		$this->assertNull($this->readAhead()->dueSince('anna'));
		$this->now += ReadAhead::IDLE_SECONDS;
		$this->assertSame($this->now, $this->readAhead()->dueSince('anna'));
	}

	// spec: SELFOLDERS-002.32
	public function testTheRowsGoOnceTheLastCandidateIsGone(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->candidates->paths = [];
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([], $this->ahead->all('anna'));
	}

	// spec: SELFOLDERS-002.34
	public function testAPhotoWhosePixelsAreStillToCompareCountsOnceAndAsNotRead(): void {
		$this->tick = 10;
		$this->readAhead()->run($this->user(), 70);

		$this->assertSame([[40, 41, 42, 30, 31, 20, 5], []], [$this->reader->reads, $this->reader->pixelReads]);
		$this->assertSame(['done' => 5, 'total' => 7], $this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.34
	public function testTheProgressSaysThatItHasNotBegun(): void {
		$this->assertSame(['done' => 0, 'total' => 0], $this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.45
	public function testItNeverHoldsMoreOfTheLibraryThanOneBlock(): void {
		foreach (range(0, 23) as $n) {
			$folder = intdiv($n, 3);
			$this->listing->addLibrary(200 + $n, "/Archive/$folder/IMG_$n.jpg", "a$n");
		}
		$this->scan();
		$this->forgetReads();
		$this->listing->takeLargestLoad();
		$this->changeLibrary(210, 'changed');
		$this->readAhead(blockFiles: 4)->run($this->user(), self::BUDGET);

		$this->assertSame(0, $this->scans->fullLoads);
		$this->assertLessThanOrEqual(4, $this->listing->takeLargestLoad());
		$this->assertSame([210], $this->reader->reads);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.45
	public function testBlocksOfOneFileChangeNeitherTheOrderNorWhatIsCompared(): void {
		$key = new ExifKey('2019:07:01 10:00:00', null, 'Maker', 'Body');
		$this->listing->addLibrary(50, self::TRIP . '/Day 3/IMG_50.jpg', 'h50', exif: $key);
		$this->listing->addLibrary(51, self::TRIP . '/Day 4/IMG_51.jpg', 'h51', exif: $key);
		$this->listing->addCopy(100, 43, self::TRIP . '/Selektion/burst.jpg', 'burst', exif: $key);
		$this->readAhead(blockFiles: 1)->run($this->user(), self::BUDGET);

		$this->assertSame([40, 41, 42, 43, 30, 31, 50, 51, 20, 5], $this->reader->reads);
		$this->assertSame([40, 30], $this->reader->pixelReads);
		$this->assertNull($this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.45
	public function testABlockIsFreedBeforeTheNextOneIsListed(): void {
		// A batch of copies keeps the one file read from reaching into the library.
		foreach (range(300, 299 + ReadAhead::BATCH) as $id) {
			$this->listing->addCopy(100, $id, self::TRIP . "/Selektion/$id.jpg", "c$id");
		}
		$this->readAhead(blockFiles: 1)->run($this->user(), 0);

		$this->assertSame([40], $this->reader->reads);
		$this->assertSame(1, $this->listing->takeLargestLoad());
		$this->assertSame(0, $this->listing->mostKept);
	}

	// spec: SELFOLDERS-002.45
	public function testALevelIsTheNearestOneOfAnySelectionFolder(): void {
		// /Trips is searched at level 1 of the first folder and at level 3 of the second.
		$this->candidates->paths = [200 => '/Trips/Auswahl', 100 => self::TRIP . '/Selektion'];
		$this->readAhead(blockFiles: 1)->run($this->user(), self::BUDGET);

		$this->assertSame([40, 41, 42, 20, 30, 31, 5], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.45
	public function testFilesThatArriveAfterTheCountNeverMakeMoreDoneThanThereAre(): void {
		foreach (range(303, 299 + ReadAhead::BATCH) as $id) {
			$this->listing->addCopy(100, $id, self::TRIP . "/Selektion/$id.jpg", "c$id");
		}
		$this->reader->onRead = function (): void {
			$this->reader->onRead = null;
			foreach (range(500, 499 + 2 * ReadAhead::BATCH) as $id) {
				$this->listing->addLibrary($id, "/Archive/IMG_$id.jpg", "h$id");
			}
		};
		$this->work->quietFor = 2;
		$this->readAhead(blockFiles: 1)->run($this->user(), self::BUDGET);

		$this->assertCount(2 * ReadAhead::BATCH, $this->reader->reads);
		$this->assertSame(['done' => 24, 'total' => 24], $this->readAhead()->progress($this->user()));
	}

	// spec: SELFOLDERS-002.45
	public function testOnlyThePicturesACopyMayMatchCountForTheMatch(): void {
		// 3 copies, a block of 1 and the 2 matched originals; the library holds 4.
		$this->readAhead(blockFiles: 1, maxHeld: 6)->run($this->user(), self::BUDGET);

		$this->assertSame([40, 30], $this->reader->pixelReads);
		$this->assertTrue((new ReadAheadStates($this->userConfig()))->get('anna')?->complete);
	}

	// spec: SELFOLDERS-002.45
	public function testTooManyCopiesEndTheRunBeforeTheLibraryIsListed(): void {
		$this->readAhead(maxHeld: 2)->run($this->user(), self::BUDGET);

		$this->assertSame([], $this->listing->excludedCalls);
	}

	// spec: SELFOLDERS-002.45
	public function testALibraryStillTooLargeAfterNewFilesWereReadIsNotLoggedAgain(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning');
		$this->logger = $logger;
		$this->readAhead(1, 5)->run($this->user(), self::BUDGET);
		$this->listing->addLibrary(6, '/Archive/IMG_6.jpg', 'h6');
		$this->listing->addLibrary(7, '/Archive/2/IMG_7.jpg', 'h7');
		$this->readAhead(1, 5)->run($this->user(), 0);
		$this->assertNull($this->readAhead()->progress($this->user()));
		$this->assertSame($this->now, $this->readAhead()->dueSince('anna'));
		$this->readAhead(1, 5)->run($this->user(), self::BUDGET);

		$this->assertCount(9, $this->reader->reads);
	}

	/** @return array<string, array{int, int, int}> the most rows held, the most files and the files read before the run ends; the library's largest block holds one file */
	public static function tooLarge(): array {
		return ['the copies' => [2, 1_000, 0], 'the largest block beside the copies' => [3, 1_000, 0], 'the library' => [1_000, 6, 0], 'what the copies may match' => [5, 1_000, 7]];
	}

	// spec: SELFOLDERS-002.45
	#[DataProvider('tooLarge')]
	public function testALibraryTooLargeEndsTheRunInOrderAndIsLoggedOnce(int $maxHeld, int $maxFiles, int $read): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('The library is too large to read ahead for the selection folders', $this->callback(static fn (array $context): bool => $context['user'] === 'anna'));
		$this->logger = $logger;
		$this->readAhead(1, $maxHeld, $maxFiles)->run($this->user(), self::BUDGET);
		$this->assertNull($this->readAhead()->dueSince('anna'));
		$this->assertNull($this->readAhead()->progress($this->user()));
		$this->now += ReadAhead::IDLE_SECONDS;
		$this->readAhead(1, $maxHeld, $maxFiles)->run($this->user(), self::BUDGET);

		$this->assertCount($read, $this->reader->reads);
		$this->assertSame([], $this->reader->pixelReads());
		$this->assertSame([self::LOCK, self::LOCK], $this->locks->released);
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->assertCount(7, $this->reader->reads());
		$this->assertSame([40, 30], $this->reader->pixelReads());
	}

	// spec: SELFOLDERS-002.45
	public function testTheRowsOfATooLargeLibraryGoOnceTheLastCandidateIsGone(): void {
		$this->readAhead()->run($this->user(), self::BUDGET);
		$this->now += ReadAhead::IDLE_SECONDS;
		$this->readAhead(maxFiles: 1)->run($this->user(), self::BUDGET);
		$this->assertCount(7, $this->ahead->all('anna'));
		$this->candidates->paths = [];
		$this->readAhead()->run($this->user(), self::BUDGET);

		$this->assertSame([], $this->ahead->all('anna'));
	}

	// spec: SELFOLDERS-002.35
	public function testAScanChunkNeverLoadsEveryFileRow(): void {
		$this->scan();
		$this->assertSame(0, $this->scans->fullLoads);
		$this->assertSame([self::TRIP], $this->scans->libraryLoads[0]);
	}
}
