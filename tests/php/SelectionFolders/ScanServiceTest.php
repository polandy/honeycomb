<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\ScanNotFoundException;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;

/** The scan job: passes, chunks, place, the facts per copy, Stop and Scan again (SELFOLDERS-002). */
final class ScanServiceTest extends TestCase {
	private FakeScanListing $listing;
	private FakePhotoReader $reader;
	private FakeScanStore $store;
	private FakeVisualHashStore $visual;
	private int $now = 1_000;
	private int $scans = 0;

	#[\Override]
	protected function setUp(): void {
		$this->listing = new FakeScanListing();
		$this->reader = new FakePhotoReader();
		$this->store = new FakeScanStore();
		$this->visual = new FakeVisualHashStore();
		$this->listing->folders = [100 => '/selektion-trip-a-2010', 200 => '/Auswahl 2011'];
		$key = new ExifKey('2009:05:01 10:00:00', null, 'Maker', 'Body One');
		$this->listing->addCopy(100, 1, '/selektion-trip-a-2010/016-IMG_3107.jpg', 'same', exif: $key);
		$this->listing->addCopy(100, 2, '/selektion-trip-a-2010/017-IMG_3111.jpg', 'resaved', ids: new DocumentIds([], ['did:3111']), pixel: 'p3111');
		$this->listing->addCopy(200, 3, '/Auswahl 2011/IMG_9.jpg', 'lonely');
		$this->listing->addLibrary(10, '/Photos/01-city-a/IMG_3107.jpg', 'same', exif: $key);
		$this->listing->addLibrary(11, '/Photos/01-city-a/IMG_3111.jpg', 'orig3111', ids: new DocumentIds(['did:3111']), pixel: 'p3111');
		$this->listing->addLibrary(12, '/Photos/01-city-a/IMG_4000.jpg', 'other');
	}

	private function service(int $chunk = 2): ScanService {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => sprintf('scan%016d', ++$this->scans));
		return new ScanService($this->store, $this->listing, $this->reader, $time, $random, $this->visual, $chunk);
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		return $user;
	}

	/** @return array<string, mixed> the last status */
	private function runToEnd(ScanService $service, string $scanId): array {
		do {
			$status = $service->run($this->user(), $scanId);
		} while ($status['done'] !== true);
		return $status;
	}

	// spec: SELFOLDERS-002.14
	public function testStartAnswersTheIdTheCopyCountAndEveryPassFromTheFirstFrame(): void {
		$status = $this->service()->start($this->user(), [100, 200]);

		$this->assertSame('scan0000000000000001', $status['scanId']);
		$this->assertSame(3, $status['copies']);
		$this->assertSame(['copies', 1], [$status['pass'], $status['level']]);
		$this->assertSame(['library' => ['done' => 0, 'total' => 3], 'copies' => ['done' => 0, 'total' => 3], 'match' => ['done' => 0, 'total' => 3]], $status['passes']);
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.14
	public function testEachRunTakesAChunkOfTheCurrentPassAndTheCountsGrow(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);

		$first = $service->run($this->user(), 'scan0000000000000001');
		$this->assertSame(['done' => 2, 'total' => 3], $first['passes']['copies']);
		$this->assertFalse($first['done']);
		$status = $this->runToEnd($service, 'scan0000000000000001');

		$this->assertSame('done', $status['pass']);
		$this->assertSame(['documentId' => 1, 'contentHash' => 1, 'exif' => 0, 'left' => 1], $status['counts']);
		$this->assertSame([200, 100], $status['finished']);
	}

	// spec: SELFOLDERS-002.14
	public function testAFolderIsFinishedOnceAllItsCopiesAreMatched(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$finished = [];
		do {
			$status = $service->run($this->user(), 'scan0000000000000001');
			$finished[] = $status['finished'];
		} while ($status['done'] !== true);

		$this->assertContains([200], $finished);
	}

	// spec: SELFOLDERS-002.1, SELFOLDERS-002.5
	public function testLatestAnswersTheFactsOfEveryCopy(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');

		$latest = $service->latest($this->user());
		$copies = array_column($latest['copies'], null, 'fileId');

		$this->assertSame('content-hash', $copies[1]['rule']);
		$this->assertSame([['members' => [['fileId' => 10, 'path' => '/Photos/01-city-a/IMG_3107.jpg', 'contentHash' => 'same', 'raw' => false, 'etag' => 'e10']], 'sidecars' => []]], $copies[1]['originals']);
		$this->assertNull($copies[1]['pixels']);
		$this->assertSame('document-id', $copies[2]['rule']);
		$this->assertSame('equal', $copies[2]['pixels']);
		$this->assertNull($copies[3]['rule']);
		$this->assertSame([], $copies[3]['originals']);
		$this->assertSame(['folderId' => 100, 'path' => '/selektion-trip-a-2010', 'name' => 'selektion-trip-a-2010', 'included' => true, 'trip' => null, 'kind' => 'selection', 'scanned' => true, 'originals' => []], $latest['folders'][1]);
		$this->assertSame(1_000, $latest['scan']['scannedAt'] ?? null);
	}

	// spec: SELFOLDERS-005.4
	public function testLatestAnswersTheSidecarsOfEachCopyForTheTrashStep(): void {
		$this->listing->copies[4] = FileRow::listed(4, FileRow::COPY, 1, 100, '/selektion-trip-a-2010/016-IMG_3107.jpg.xmp', 10, 'e4', FileRow::SIDECAR);
		FakeScanListing::$facts[4] = ['ids' => new DocumentIds(), 'exif' => null, 'hash' => '', 'pixel' => null];
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');

		$copies = array_column($service->latest($this->user())['copies'], null, 'fileId');

		$this->assertSame([['fileId' => 4, 'etag' => 'e4', 'path' => '/selektion-trip-a-2010/016-IMG_3107.jpg.xmp']], $copies[1]['sidecars']);
		$this->assertSame([], $copies[2]['sidecars']);
	}

	// spec: EDIT-007.2
	public function testLatestAnswersTheSidecarsOfEachOriginalForItsEdit(): void {
		$this->listing->library[11] = FileRow::listed(11, FileRow::LIBRARY, 10, null, '/Photos/01-city-a/IMG_3107.jpg.xmp', 10, 'e11', FileRow::SIDECAR);
		FakeScanListing::$facts[11] = ['ids' => new DocumentIds(), 'exif' => null, 'hash' => '', 'pixel' => null];
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');

		$copies = array_column($service->latest($this->user())['copies'], null, 'fileId');

		$this->assertSame([['fileId' => 11, 'etag' => 'e11', 'path' => '/Photos/01-city-a/IMG_3107.jpg.xmp']], $copies[1]['originals'][0]['sidecars']);
	}

	// spec: SELFOLDERS-006.3
	public function testLatestListsThePathsOfTheOriginalsAnyRunTaggedPerFolder(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');
		$this->store->startRun('anna', 'run1', [100], 600);
		$this->store->logTags('anna', 'run1', [
			new LogEntry(100, 10, ['Selektion/a'], LogEntry::TAGGED, 601, null),
			new LogEntry(100, 11, ['Selektion/a'], LogEntry::TAGGED, 601, 700),
			new LogEntry(100, 3, ['Selektion/a'], LogEntry::TAGGED, 601, null),
			new LogEntry(100, 10, [], LogEntry::TRASHED, 602, null),
		]);
		$this->store->startRun('anna', 'run2', [100], 700);
		$this->store->logTags('anna', 'run2', [new LogEntry(100, 11, ['Selektion/a'], LogEntry::SKIPPED, 701, null)]);

		$folders = array_column($service->latest($this->user())['folders'], 'originals', 'folderId');

		$this->assertSame([200 => [], 100 => ['/Photos/01-city-a/IMG_3107.jpg']], $folders);
	}

	// spec: SELFOLDERS-002.5, SELFOLDERS-002.6
	public function testPixelsDifferOrAreNotComparable(): void {
		$this->listing->addCopy(100, 4, '/selektion-trip-a-2010/018.jpg', 'edited', ids: new DocumentIds(['did:5']), pixel: 'px-edited');
		$this->listing->addLibrary(13, '/Photos/b/IMG_5.jpg', 'orig5', ids: new DocumentIds(['did:5']), pixel: 'px-orig');
		$this->listing->addCopy(100, 5, '/selektion-trip-a-2010/019.jpg', 'huge', ids: new DocumentIds(['did:6']), pixel: null);
		$this->listing->addLibrary(14, '/Photos/b/IMG_6.jpg', 'orig6', ids: new DocumentIds(['did:6']), pixel: 'px6');
		$service = $this->service();
		$service->start($this->user(), [100]);
		$this->runToEnd($service, 'scan0000000000000001');

		$copies = array_column($this->service()->latest($this->user())['copies'], 'pixels', 'fileId');

		$this->assertSame('differ', $copies[4]);
		$this->assertSame('not-comparable', $copies[5]);
	}

	// spec: SELFOLDERS-002.46
	public function testAPhotoThatEndsTheProcessIsNotComparableInTheNextChunk(): void {
		$this->reader->killing = [11];
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		try {
			$this->runToEnd($service, 'scan0000000000000001');
			$this->fail('No photo ended the process');
		} catch (KilledProcess) {
			$this->assertSame([2, 11], $this->reader->pixelReads);
		}

		$status = $this->runToEnd($service, 'scan0000000000000001');

		$this->assertSame([2, 11], $this->reader->pixelReads);
		$this->assertSame([200, 100], $status['finished']);
		$this->assertSame('not-comparable', array_column($service->latest($this->user())['copies'], 'pixels', 'fileId')[2]);
	}

	// spec: SELFOLDERS-002.46
	public function testScanAgainTriesAPhotoWithoutAPixelHashAgain(): void {
		$this->reader->tooLarge = [11];
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');
		$pixels = fn (): ?string => array_column($service->latest($this->user())['copies'], 'pixels', 'fileId')[2];
		$this->assertSame('not-comparable', $pixels());

		$this->reader->tooLarge = [];
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000002');

		$this->assertSame('equal', $pixels());
		$this->assertSame([2, 11, 11], $this->reader->pixelReads);
	}

	// spec: SELFOLDERS-002.46
	public function testAnOriginalOfTwoCopiesIsDecodedAndNamedOnce(): void {
		$this->listing->addCopy(100, 4, '/selektion-trip-a-2010/018.jpg', 'resaved again', ids: new DocumentIds([], ['did:3111']), pixel: 'p3111');
		$this->reader->killing = [11];
		$service = $this->service(100);
		$service->start($this->user(), [100, 200]);
		try {
			$this->runToEnd($service, 'scan0000000000000001');
			$this->fail('No photo ended the process');
		} catch (KilledProcess) {
			$this->assertSame([], $this->reader->closed());
		}

		$this->runToEnd($service, 'scan0000000000000001');

		$this->assertSame([11], $this->reader->closed());
		$this->assertSame([2, 11, 4], $this->reader->pixelReads);
	}

	/** Leaves the files' pixel hashes as an update finds those of an earlier format: missing. */
	private function dropPixelHashes(): void {
		$rows = $this->store->rows('anna', [2, 11]);
		$this->assertCount(2, array_filter($rows, static fn (FileRow $row): bool => $row->hasPixelHash()));
		$this->store->saveFiles('anna', array_map(static fn (FileRow $row): FileRow => $row->withPixelHash(null)->withoutMissingPixels(), $rows));
	}

	private function pixelsOfTheReEncodedCopy(ScanService $service): ?string {
		return array_column($service->latest($this->user())['copies'], 'pixels', 'fileId')[2];
	}

	// spec: SELFOLDERS-002.47
	public function testAFinishedScansEqualVerdictDoesNotOutliveItsHashes(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');
		$this->assertSame('equal', $this->pixelsOfTheReEncodedCopy($service));

		$this->dropPixelHashes();
		$this->assertSame('not-comparable', $this->pixelsOfTheReEncodedCopy($service));

		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000002');
		$this->assertSame('equal', $this->pixelsOfTheReEncodedCopy($service));
	}

	// spec: SELFOLDERS-002.47
	public function testAScanResumedAfterItsHashesWentDoesNotKeepAnEqualVerdict(): void {
		// Matched after the re-encoded copy, so the scan is still open then.
		$this->listing->addCopy(100, 4, '/selektion-trip-a-2010/018.jpg', 'lonely too');
		$service = $this->service(1);
		$service->start($this->user(), [100, 200]);
		do {
			$status = $service->run($this->user(), 'scan0000000000000001');
			$found = array_filter($this->store->pairs('anna'), static fn (PairRow $pair): bool => $pair->pixels === PairRow::PIXELS_EQUAL);
		} while ($found === [] && !$status['done']);
		$this->assertSame([1, false], [count($found), $status['done']]);

		$this->dropPixelHashes();
		$this->runToEnd($service, 'scan0000000000000001');

		$this->assertSame('not-comparable', $this->pixelsOfTheReEncodedCopy($service));
	}

	// spec: SELFOLDERS-002.9
	public function testAnAmbiguousMatchTakesNoPixelHash(): void {
		$this->listing->addLibrary(15, '/Photos/c/IMG_3111.jpg', 'dup3111', ids: new DocumentIds(['did:3111']), pixel: 'p3111');
		$service = $this->service();
		$service->start($this->user(), [100]);
		$this->runToEnd($service, 'scan0000000000000001');

		$copy = array_column($this->service()->latest($this->user())['copies'], null, 'fileId')[2];

		$this->assertSame('document-id', $copy['rule']);
		$this->assertCount(2, $copy['originals']);
		$this->assertNull($copy['pixels']);
		$this->assertSame([], $this->reader->pixelReads);
	}

	// spec: SELFOLDERS-002.13
	public function testTheLibraryLeavesOutEveryTickedFolder(): void {
		$this->service()->start($this->user(), [100, 200]);

		$this->assertSame([[100, 200]], $this->listing->excludedCalls);
	}

	// spec: SELFOLDERS-002.15, SELFOLDERS-002.16
	public function testARunAfterAnInterruptionGoesOnFromThePlaceWithoutReadingAgain(): void {
		$this->service()->start($this->user(), [100, 200]);
		$this->service()->run($this->user(), 'scan0000000000000001');
		$this->service()->run($this->user(), 'scan0000000000000001');
		$readBefore = $this->reader->reads;

		$status = $this->runToEnd($this->service(), 'scan0000000000000001');

		$this->assertSame('done', $status['pass']);
		$all = $this->reader->reads;
		$this->assertSame(array_values(array_unique($all)), $all);
		$this->assertSame($readBefore, array_slice($all, 0, count($readBefore)));
	}

	// spec: SELFOLDERS-002.15
	public function testStopEndsTheScanAndUnfinishedFoldersAreNotScanned(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$service->run($this->user(), 'scan0000000000000001');

		$status = $service->stop($this->user(), 'scan0000000000000001');
		$after = $service->run($this->user(), 'scan0000000000000001');

		$this->assertTrue($status['stopped']);
		$this->assertTrue($after['done']);
		$this->assertSame(['done' => 2, 'total' => 3], $after['passes']['copies']);
		$this->assertSame([false, false], array_column($service->latest($this->user())['folders'], 'scanned'));
	}

	// spec: SELFOLDERS-002.17
	public function testScanAgainReadsOnlyTheChangedCopy(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');
		$this->reader->reads = [];
		$this->listing->addCopy(100, 2, '/selektion-trip-a-2010/017-IMG_3111.jpg', 'edited-now', etag: 'changed', pixel: 'other');

		$status = $service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000002');

		$this->assertSame(['library' => ['done' => 3, 'total' => 3], 'copies' => ['done' => 2, 'total' => 3], 'match' => ['done' => 0, 'total' => 3]], $status['passes']);
		$this->assertSame([2], $this->reader->reads());
	}

	// spec: SELFOLDERS-002.18
	public function testAnUnreadableCopyIsLoggedAndTheScanGoesOn(): void {
		$this->reader->unreadable = [3];
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$status = $this->runToEnd($service, 'scan0000000000000001');

		$copy = array_column($service->latest($this->user())['copies'], null, 'fileId')[3];
		$this->assertTrue($copy['unreadable']);
		$this->assertSame('done', $status['pass']);
	}

	// spec: SELFOLDERS-002.20
	public function testAMalformedStartStoresNothing(): void {
		$tooMany = range(1, 201);
		foreach ([[], 'x', [100, 'a'], [100, 100], $tooMany, [999]] as $folders) {
			try {
				$this->service()->start($this->user(), $folders);
				$this->fail('accepted ' . var_export($folders, true));
			} catch (InvalidRequestException $refused) {
				$this->assertInstanceOf(InvalidRequestException::class, $refused);
			}
		}
		$this->assertSame([], $this->store->folders('anna'));
		$this->assertSame([], $this->store->files('anna'));
	}

	// spec: SELFOLDERS-002.20
	public function testAScanOfAnotherUserIsNotFound(): void {
		$this->service()->start($this->user(), [100]);
		$other = $this->createStub(IUser::class);
		$other->method('getUID')->willReturn('bert');

		$this->expectException(ScanNotFoundException::class);
		$this->service()->run($other, 'scan0000000000000001');
	}

	// spec: SELFOLDERS-001.6
	public function testLatestWithoutAScanIsEmpty(): void {
		$this->assertSame(['scan' => null, 'folders' => [], 'copies' => []], $this->service()->latest($this->user()));
	}

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.8
	public function testPairFlagsStayAcrossALatestAndScanAgain(): void {
		$service = $this->service();
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000001');

		$service->setPair($this->user(), 1, ['excluded' => true]);
		$service->setPair($this->user(), 2, ['notACopy' => true]);
		$service->start($this->user(), [100, 200]);
		$this->runToEnd($service, 'scan0000000000000002');
		$copies = array_column($service->latest($this->user())['copies'], null, 'fileId');

		$this->assertSame([true, false], [$copies[1]['excluded'], $copies[1]['notACopy']]);
		$this->assertSame([false, true], [$copies[2]['excluded'], $copies[2]['notACopy']]);
	}

	// spec: SELFOLDERS-003.7
	public function testAFlagOfAnUnknownCopyOrAMalformedBodyIsRefused(): void {
		$service = $this->service();
		$service->start($this->user(), [100]);
		$this->runToEnd($service, 'scan0000000000000001');

		foreach ([[999, ['excluded' => true]], [1, []], [1, ['excluded' => 'yes']], [1, ['other' => true]]] as [$copy, $body]) {
			try {
				$service->setPair($this->user(), $copy, $body);
				$this->fail('accepted ' . var_export($body, true));
			} catch (InvalidRequestException $refused) {
				$this->assertInstanceOf(InvalidRequestException::class, $refused);
			}
		}
	}

	// spec: SELFOLDERS-003.3, SELFOLDERS-003.10
	public function testAFolderKeepsItsTickAndTripTag(): void {
		$service = $this->service();
		$service->start($this->user(), [100]);

		$service->setFolder($this->user(), 100, ['included' => false, 'trip' => 'Asia 2009']);
		$folder = $service->latest($this->user())['folders'][0];

		$this->assertSame([false, 'Asia 2009'], [$folder['included'], $folder['trip']]);
		foreach ([['trip' => 'a/b'], ['trip' => 'a|b'], ['trip' => '  '], ['included' => 1], []] as $body) {
			try {
				$service->setFolder($this->user(), 100, $body);
				$this->fail('accepted ' . var_export($body, true));
			} catch (InvalidRequestException $refused) {
				$this->assertInstanceOf(InvalidRequestException::class, $refused);
			}
		}
		$this->expectException(InvalidRequestException::class);
		$service->setFolder($this->user(), 999, ['included' => true]);
	}

	// spec: SELFOLDERS-003.13
	public function testAFolderTakesTheKindOfItsNameUntilTheUserSwitchesIt(): void {
		$service = $this->service();
		$service->start($this->user(), [100]);
		$this->assertSame('selection', $service->latest($this->user())['folders'][0]['kind']);

		$service->setFolder($this->user(), 100, ['kind' => 'slideshow']);

		$folder = $service->latest($this->user())['folders'][0];
		$this->assertSame(['slideshow', null], [$folder['kind'], $folder['trip']]);
		foreach ([['kind' => 'doubtful'], ['kind' => ''], ['kind' => null], ['kind' => 1]] as $body) {
			try {
				$service->setFolder($this->user(), 100, $body);
				$this->fail('accepted ' . var_export($body, true));
			} catch (InvalidRequestException $refused) {
				$this->assertSame(Reason::BadValue, $refused->reason);
			}
		}
		$this->assertSame('slideshow', $service->latest($this->user())['folders'][0]['kind']);
	}
}
