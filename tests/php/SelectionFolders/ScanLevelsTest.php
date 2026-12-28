<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\SelectionFolders\CopyMatcher;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\ScanReport;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;

/**
 * The search outward from each selection folder, level by level (SELFOLDERS-002.21 to 002.26, ADR 0113).
 * @psalm-import-type Status from ScanReport
 */
final class ScanLevelsTest extends TestCase {
	private const string SCAN = 'scan0000000000000001';
	private const string SARDINIA = '/Trips/2019/2019-07 Sardinien';
	private const string ROME = '/Trips/2019/2019-10 Rom';
	private const string VIENNA = '/Trips/2018/2018-05 Wien';
	private FakeScanListing $listing;
	private FakePhotoReader $reader;
	private FakeScanStore $store;
	private FakeVisualHashStore $visual;
	private int $scans = 0;

	#[\Override]
	protected function setUp(): void {
		$this->listing = new FakeScanListing();
		$this->reader = new FakePhotoReader();
		$this->store = new FakeScanStore();
		$this->visual = new FakeVisualHashStore();
		$this->listing->folders = [100 => self::SARDINIA . '/Selektion', 200 => self::ROME . '/Auswahl/Selektion', 300 => self::VIENNA . '/Selektion'];
		$this->listing->addLibrary(10, self::SARDINIA . '/Day 1/IMG_10.jpg', 'h10', ids: new DocumentIds(['did:10']));
		$this->listing->addLibrary(11, self::SARDINIA . '/Day 2/IMG_11.jpg', 'h11');
		$this->listing->addLibrary(20, self::ROME . '/Originals/IMG_20.jpg', 'h20', ids: new DocumentIds(['did:20']));
		$this->listing->addLibrary(30, self::VIENNA . '/IMG_30.jpg', 'h30', ids: new DocumentIds(['did:30']));
		$this->listing->addLibrary(40, '/Trips/2018/2018-06 Paris/IMG_40.jpg', 'h40', ids: new DocumentIds(['did:40']));
		$this->listing->addLibrary(50, '/Archive/IMG_50.jpg', 'h50', ids: new DocumentIds(['did:50']));
		$this->listing->addCopy(100, 1, self::SARDINIA . '/Selektion/IMG_10.jpg', 'c1', ids: new DocumentIds([], ['did:10']));
		$this->listing->addCopy(100, 2, self::SARDINIA . '/Selektion/IMG_11.jpg', 'h11');
		$this->listing->addCopy(200, 3, self::ROME . '/Auswahl/Selektion/IMG_20.jpg', 'c3', ids: new DocumentIds([], ['did:20']));
		$this->listing->addCopy(300, 4, self::VIENNA . '/Selektion/IMG_30.jpg', 'c4', ids: new DocumentIds([], ['did:30']));
		$this->listing->addCopy(300, 5, self::VIENNA . '/Selektion/IMG_40.jpg', 'c5', ids: new DocumentIds([], ['did:40']));
	}

	private function service(int $chunk = 100): ScanService {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_000);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => sprintf('scan%016d', ++$this->scans));
		return new ScanService($this->store, $this->listing, $this->reader, $time, $random, $this->visual, $chunk);
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		return $user;
	}

	/** @return non-empty-list<Status> every status the runs answered */
	private function scan(int $chunk = 100): array {
		$service = $this->service($chunk);
		$statuses = [$service->start($this->user(), [100, 200, 300])];
		do {
			$statuses[] = $service->run($this->user(), self::SCAN);
		} while ($statuses[count($statuses) - 1]['done'] !== true);
		return $statuses;
	}

	/** @return array<int, array{?string, list<int>}> rule and originals by copy id */
	private function pairsFound(): array {
		$found = [];
		foreach ($this->store->pairs('anna') as $pair) {
			$found[$pair->copyId] = [$pair->rule?->value, $pair->originals];
		}
		ksort($found);
		return $found;
	}

	/** @return list<int> the library files read, in order */
	private function libraryReads(): array {
		return array_values(array_filter($this->reader->reads, fn (int $fileId): bool => isset($this->listing->library[$fileId])));
	}

	// spec: SELFOLDERS-002.21
	public function testOriginalsBesideTheSelectionFolderAreFoundWithoutReadingTheRestOfTheLibrary(): void {
		unset($this->listing->folders[200], $this->listing->folders[300]);
		$service = $this->service();
		$service->start($this->user(), [100]);
		do {
			$status = $service->run($this->user(), self::SCAN);
		} while ($status['done'] !== true);

		$this->assertSame([1 => ['document-id', [10]], 2 => ['content-hash', [11]]], $this->pairsFound());
		$this->assertSame([10, 11], $this->libraryReads());
	}

	// spec: SELFOLDERS-002.22
	public function testAFolderGoesUpALevelOnlyWhileACopyIsLeftAndReadsEachFileOnce(): void {
		$this->scan();

		$this->assertSame([1 => ['document-id', [10]], 2 => ['content-hash', [11]], 3 => ['document-id', [20]], 4 => ['document-id', [30]], 5 => ['document-id', [40]]], $this->pairsFound());
		$this->assertSame([10, 11, 30, 20, 40], $this->libraryReads());
	}

	// spec: SELFOLDERS-002.22
	public function testACopyWithoutAnOriginalSearchesUpToTheUserRootAndReadsNoFileTwice(): void {
		$this->listing->addCopy(100, 6, self::SARDINIA . '/Selektion/renamed.jpg', 'c6');
		$this->scan();

		$this->assertSame([null, []], $this->pairsFound()[6]);
		$this->assertSame(['document-id', [10]], $this->pairsFound()[1]);
		$reads = $this->libraryReads();
		sort($reads);
		$this->assertSame([10, 11, 20, 30, 40, 50], $reads);
	}

	// spec: SELFOLDERS-002.23
	public function testTheNearestLevelWinsOverAFartherPictureOfTheSameKey(): void {
		$key = new ExifKey('2018:05:01 10:00:00', null, 'Maker', 'Body One');
		$this->listing->addLibrary(31, self::VIENNA . '/IMG_31.jpg', 'h31', exif: $key);
		$this->listing->addLibrary(51, '/Archive/IMG_51.jpg', 'h51', exif: $key);
		$this->listing->addCopy(300, 7, self::VIENNA . '/Selektion/IMG_31.jpg', 'c7', exif: $key);
		$this->scan();

		$this->assertSame(['exif', [31]], $this->pairsFound()[7]);
		$this->assertNotContains(51, $this->libraryReads());
	}

	// spec: SELFOLDERS-002.27
	public function testTheVisualTieBreakDecidesBetweenTwoPicturesOfOneLevel(): void {
		$key = new ExifKey('2018:05:01 10:00:00', null, 'Maker', 'Body One');
		$this->listing->addLibrary(31, self::VIENNA . '/IMG_31.jpg', 'h31', exif: $key);
		$this->listing->addLibrary(32, self::VIENNA . '/Day 2/IMG_32.jpg', 'h32', exif: $key);
		$this->listing->addLibrary(51, '/Archive/IMG_51.jpg', 'h51', exif: $key);
		$this->listing->addCopy(300, 7, self::VIENNA . '/Selektion/IMG_32.jpg', 'c7', exif: $key);
		foreach ([7 => '0000000000000000', 31 => '00000000000003ff', 32 => '0000000000000001', 51 => '0000000000000000'] as $fileId => $hash) {
			$this->visual->rows[$fileId] = new VisualHash($fileId, 'e' . $fileId, 1, $hash);
		}
		$this->scan();

		$this->assertSame(['exif', [32]], $this->pairsFound()[7]);
		$this->assertNotContains(51, $this->libraryReads());
	}

	// spec: SELFOLDERS-002.23
	public function testTwoPicturesOfOneLevelStayAmbiguousAndTheFolderGoesNoHigher(): void {
		$key = new ExifKey('2018:05:01 10:00:00', null, 'Maker', 'Body One');
		$this->listing->addLibrary(31, self::VIENNA . '/IMG_31.jpg', 'h31', exif: $key);
		$this->listing->addLibrary(32, self::VIENNA . '/Day 2/IMG_32.jpg', 'h32', exif: $key);
		$this->listing->addCopy(300, 7, self::VIENNA . '/Selektion/IMG_31.jpg', 'c7', exif: $key);
		unset($this->listing->copies[5]);
		$this->scan();

		$this->assertSame(['exif', [31, 32]], $this->pairsFound()[7]);
		$this->assertNotContains(40, $this->libraryReads());
	}

	// spec: SELFOLDERS-002.24
	public function testTheMatchesEqualThoseOfTheWholeLibraryOnTheSameFixture(): void {
		$this->listing->addCopy(100, 6, self::SARDINIA . '/Selektion/renamed.jpg', 'c6');
		$this->listing->addCopy(300, 8, self::VIENNA . '/Selektion/IMG_50.jpg', 'c8', ids: new DocumentIds([], ['did:50']));
		$this->scan();

		$library = array_map(fn (FileRow $row): FileRow => (new FakePhotoReader())->read($this->user(), $row, true), array_values($this->listing->library));
		$wholeLibrary = [];
		foreach ($this->listing->copies as $copyId => $copy) {
			$match = (new CopyMatcher($library))->match([(new FakePhotoReader())->read($this->user(), $copy, true)]);
			$wholeLibrary[$copyId] = [$match->rule?->value, $match->pictures];
		}
		ksort($wholeLibrary);

		$this->assertSame($wholeLibrary, $this->pairsFound());
		$this->assertSame([null, []], $this->pairsFound()[6]);
		$this->assertSame(['document-id', [50]], $this->pairsFound()[8]);
	}

	// spec: SELFOLDERS-002.25
	public function testTheProgressNamesTheLevelAndCountsTheFilesItSearches(): void {
		$statuses = $this->scan(1);

		$this->assertSame(['copies', 1], [$statuses[0]['pass'], $statuses[0]['level']]);
		$levels = [];
		foreach ($statuses as $status) {
			if ($status['pass'] === ScanService::LIBRARY) {
				$levels[$status['level']] = $status['passes']['library']['total'];
			}
		}
		$this->assertSame([1 => 3, 2 => 3], $levels);
		$last = $statuses[count($statuses) - 1];
		$this->assertSame(['done', 0], [$last['pass'], $last['level']]);
	}

	// spec: SELFOLDERS-002.25
	public function testARunInterruptedAtAnyPlaceGoesOnToTheSameMatchesReadingEachFileOnce(): void {
		$this->listing->addCopy(100, 6, self::SARDINIA . '/Selektion/renamed.jpg', 'c6');
		$this->service(1)->start($this->user(), [100, 200, 300]);
		do {
			$status = $this->service(1)->run($this->user(), self::SCAN);
		} while ($status['done'] !== true);
		$interrupted = $this->pairsFound();
		$reads = $this->reader->reads;

		$this->assertCount(count(array_unique($reads)), $reads);
		$this->store = new FakeScanStore();
		$this->scans = 0;
		$this->scan();
		$this->assertSame($this->pairsFound(), $interrupted);
	}

	// spec: SELFOLDERS-002.18
	public function testAnUnreadableLibraryFileIsNoOriginalAndTheSearchGoesOn(): void {
		$this->reader->unreadable = [10];
		$this->scan();

		$this->assertSame([null, []], $this->pairsFound()[1]);
		$this->assertSame(['document-id', [40]], $this->pairsFound()[5]);
		$this->assertContains(50, $this->libraryReads());
	}

	// spec: SELFOLDERS-002.26
	public function testScanAgainReadsOnlyTheChangedLibraryFile(): void {
		$this->scan();
		$this->reader->reads = [];
		$this->listing->library[30] = FileRow::listed(30, FileRow::LIBRARY, 30, null, self::VIENNA . '/IMG_30.jpg', 10, 'changed', FileRow::RENDERED);

		$service = $this->service();
		$service->start($this->user(), [100, 200, 300]);
		do {
			$status = $service->run($this->user(), 'scan0000000000000002');
		} while ($status['done'] !== true);

		$this->assertSame([30], $this->reader->reads());
		$this->assertSame(['document-id', [30]], $this->pairsFound()[4]);
	}
}
