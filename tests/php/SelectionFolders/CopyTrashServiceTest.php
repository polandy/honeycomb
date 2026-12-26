<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\SelectionFolders\CopyTrashService;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\FileNow;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Node;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The trash step's server re-check: a pair goes only while the scan, the copy, the tag and the original still hold (SELFOLDERS-005). */
final class CopyTrashServiceTest extends TestCase {
	use TrashServiceFixtures;

	private const string FOLDER = '/Library/selektion-trip-a-2010';
	private const string TAG = 'Selektion/trip-a-2010';
	private const int SELECTION = 100;
	private const int OTHER_SELECTION = 200;
	private const string IDENTICAL_HASH = 'aaaa';
	private const string COPY_HASH = 'bbbb';
	private const string ORIGINAL_HASH = 'cccc';
	private const string PIXELS = 'pppp';

	private FakeScanStore $store;
	private FakeOriginalReader $reader;

	/** @var array<int, Node> */
	private array $nodes = [];

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeScanStore();
		$this->reader = new FakeOriginalReader();
		// Original 1 with identical copy 3 and its sidecar 4; original 5 with re-encoded copy 6.
		$this->store->startScan('alice', 'scan1', [self::SELECTION => self::FOLDER, self::OTHER_SELECTION => '/Library/selektion-b'], 10);
		$this->store->saveFiles('alice', [
			self::row(1, FileRow::LIBRARY, 1, null, '/Library/01-city-a/IMG_3107.jpg', FileRow::RENDERED, self::IDENTICAL_HASH),
			self::row(3, FileRow::COPY, 3, self::SELECTION, self::FOLDER . '/016-IMG_3107.jpg', FileRow::RENDERED, self::IDENTICAL_HASH, size: 4000),
			self::row(4, FileRow::COPY, 3, self::SELECTION, self::FOLDER . '/016-IMG_3107.jpg.xmp', FileRow::SIDECAR, null, size: 200),
			self::row(5, FileRow::LIBRARY, 5, null, '/Library/01-city-a/IMG_3190.jpg', FileRow::RENDERED, self::ORIGINAL_HASH),
			self::row(6, FileRow::COPY, 6, self::SELECTION, self::FOLDER . '/022-IMG_3190.jpg', FileRow::RENDERED, self::COPY_HASH, self::PIXELS, size: 3000),
		]);
		$this->store->savePair('alice', new PairRow(3, self::SELECTION, 'scan1', MatchRule::DocumentId, [1], null));
		$this->store->savePair('alice', new PairRow(6, self::SELECTION, 'scan1', MatchRule::Exif, [5], PairRow::PIXELS_EQUAL));
		$this->store->startRun('alice', 'run1', [self::SELECTION], 20);
		$this->store->logTags('alice', 'run1', [self::tagged(1), self::tagged(5)]);
		foreach ([1 => '/Library/01-city-a/IMG_3107.jpg', 3 => '', 4 => '', 5 => '/Library/01-city-a/IMG_3190.jpg', 6 => ''] as $id => $path) {
			$this->reader->files[$id] = new FileNow("etag-$id", $path);
		}
		$this->reader->hashes = [1 => self::IDENTICAL_HASH, 5 => self::ORIGINAL_HASH];
		$this->reader->pixels = [5 => self::PIXELS];
		$this->reader->tags = [1 => [self::TAG], 5 => ['Other', self::TAG]];
		$this->nodes = [
			3 => $this->file(3, '016-IMG_3107.jpg'), 4 => $this->file(4, '016-IMG_3107.jpg.xmp', 'application/octet-stream'),
			6 => $this->file(6, '022-IMG_3190.jpg'),
		];
	}

	private static function row(int $id, string $kind, int $picture, ?int $folder, string $path, string $role, ?string $hash, ?string $pixels = null, int $size = 1): FileRow {
		$row = FileRow::listed($id, $kind, $picture, $folder, $path, $size, "etag-$id", $role)->withRead(new DocumentIds(), null, $hash);
		return $pixels === null ? $row : $row->withPixelHash($pixels);
	}

	private static function tagged(int $fileId, int $folderId = self::SELECTION): LogEntry {
		return new LogEntry($folderId, $fileId, [self::TAG], LogEntry::TAGGED, 30, null);
	}

	private function copyTrash(): CopyTrashService {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(900);
		return new CopyTrashService($this->store, $this->reader, $this->service($this->nodes), $this->originalsGuard(), $time);
	}

	/** @return array{copy: list<array{fileId: int, etag: string}>, original: array{fileId: int, etag: string}} */
	private static function identical(string $copyEtag = 'etag-3', string $originalEtag = 'etag-1'): array {
		return ['copy' => [['fileId' => 3, 'etag' => $copyEtag], ['fileId' => 4, 'etag' => 'etag-4']], 'original' => ['fileId' => 1, 'etag' => $originalEtag]];
	}

	/** @return array{copy: list<array{fileId: int, etag: string}>, original: array{fileId: int, etag: string}} */
	private static function reencoded(): array {
		return ['copy' => [['fileId' => 6, 'etag' => 'etag-6']], 'original' => ['fileId' => 5, 'etag' => 'etag-5']];
	}

	/**
	 * The result of each copy file, by pair.
	 * @param array{pairs: list<list<array{fileId: int, result: string}>>, freed: int} $answer
	 * @return list<list<string>>
	 */
	private static function results(array $answer): array {
		return array_map(static fn (array $pair): array => array_column($pair, 'result'), $answer['pairs']);
	}

	/**
	 * @param list<mixed> $pairs
	 * @return array{pairs: list<list<array{fileId: int, result: string}>>, freed: int}
	 */
	private function trashPairs(array $pairs): array {
		return $this->copyTrash()->trash($this->user(), $pairs);
	}

	// spec: SELFOLDERS-005.4
	public function testAVerifiedIdenticalCopyGoesToTheTrashBinWithItsSidecarAndTheOriginalStays(): void {
		$answer = $this->trashPairs([self::identical()]);

		$this->assertSame([3, 4], $this->trashed);
		$this->assertSame([[['fileId' => 3, 'result' => 'trashed'], ['fileId' => 4, 'result' => 'trashed']]], $answer['pairs']);
		$this->assertSame(4200, $answer['freed']);
		$this->assertNotContains(1, $this->trashed);
	}

	// spec: SELFOLDERS-005.4
	public function testATrashedCopyIsLoggedTrashedInTheRunOfItsOriginalAndLeavesThePreview(): void {
		$this->trashPairs([self::identical()]);

		$trashed = array_values(array_filter($this->store->logEntries('alice', 'run1'), static fn (LogEntry $e): bool => $e->action === LogEntry::TRASHED));
		$this->assertEquals([new LogEntry(self::SELECTION, 3, [], LogEntry::TRASHED, 900, null)], $trashed);
		$this->assertSame([6], array_map(static fn (PairRow $pair): int => $pair->copyId, $this->store->pairs('alice')));
		$this->assertSame([1, 5, 6], array_map(static fn (FileRow $row): int => $row->fileId, $this->store->files('alice')));
	}

	// spec: SELFOLDERS-005.7
	public function testAReEncodedCopyGoesWhenTheOriginalsPixelsAreEqualNow(): void {
		$answer = $this->trashPairs([self::reencoded()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([['trashed']], self::results($answer));
		$this->assertSame([5], $this->reader->decoded);
	}

	// spec: SELFOLDERS-005.5
	public function testAnOriginalRewrittenWithOtherBytesKeepsItsCopy(): void {
		$this->reader->hashes[1] = 'dddd';

		$answer = $this->trashPairs([self::identical(), self::reencoded()]);

		$this->assertSame([['originalChanged', 'originalChanged'], ['trashed']], self::results($answer));
		$this->assertSame([6], $this->trashed);
		$this->assertSame(3000, $answer['freed']);
		$this->assertSame([3], array_map(static fn (PairRow $pair): int => $pair->copyId, $this->store->pairs('alice')));
	}

	// spec: SELFOLDERS-005.5
	public function testAnOriginalAtAnotherEtagThanSentKeepsItsCopy(): void {
		$this->reader->files[1] = new FileNow('etag-new', '/Library/01-city-a/IMG_3107.jpg');

		$answer = $this->trashPairs([self::identical()]);

		$this->assertSame([['originalChanged', 'originalChanged']], self::results($answer));
		$this->assertSame([], $this->trashed);
	}

	// spec: SELFOLDERS-005.6
	public function testTheOriginalsHashIsComputedAgainFromItsBytesEvenAtTheSameEtag(): void {
		$this->trashPairs([self::identical()]);

		$this->assertSame([1], $this->reader->hashed);
	}

	// spec: SELFOLDERS-005.7
	public function testAReEncodedCopyWhoseOriginalsPixelsChangedStays(): void {
		$this->reader->pixels[5] = 'qqqq';

		$answer = $this->trashPairs([self::reencoded()]);

		$this->assertSame([['originalChanged']], self::results($answer));
		$this->assertSame([], $this->trashed);
	}

	// spec: SELFOLDERS-005.7
	public function testAReEncodedCopyWhoseOriginalCannotBeDecodedNowStays(): void {
		unset($this->reader->pixels[5]);

		$this->assertSame([['originalChanged']], self::results($this->trashPairs([self::reencoded()])));
	}

	/** @return array<string, array{\Closure(self): void, string}> */
	public static function originalGoneOrUntagged(): array {
		return [
			'the original was deleted' => [static function (self $test): void {
				unset($test->reader->files[1]);
			}, 'originalMissing'],
			'the original moved into a ticked selection folder' => [static fn (self $test) => $test->reader->files[1] = new FileNow('etag-1', self::FOLDER . '/sub/IMG_3107.jpg'), 'originalMissing'],
			'the tag was taken off the sidecar by hand' => [static fn (self $test) => $test->reader->tags[1] = ['Other'], 'notTagged'],
			'the run-log entry was removed' => [static fn (self $test) => $test->store->markRemoved('alice', [100], [1], 40), 'notTagged'],
			'step 1 only skipped the original' => [static function (self $test): void {
				$test->store->markRemoved('alice', [100], [1], 40);
				$test->store->logTags('alice', 'run1', [new LogEntry(100, 1, ['Selektion/trip-a-2010'], LogEntry::SKIPPED, 41, null)]);
			}, 'notTagged'],
			'the original was logged for another folder only' => [static function (self $test): void {
				$test->store->markRemoved('alice', [100], [1], 40);
				$test->store->logTags('alice', 'run1', [self::tagged(1, self::OTHER_SELECTION)]);
			}, 'notTagged'],
		];
	}

	// spec: SELFOLDERS-005.8
	/** @param \Closure(self): void $change */
	#[DataProvider('originalGoneOrUntagged')]
	public function testAnUntaggedOrMissingOriginalKeepsItsCopy(\Closure $change, string $result): void {
		$change($this);

		$answer = $this->trashPairs([self::identical()]);

		$this->assertSame([[$result, $result]], self::results($answer));
		$this->assertSame([], $this->trashed);
		$this->assertSame([], $this->reader->hashed);
	}

	// spec: SELFOLDERS-005.8
	public function testATagLoggedInAnEarlierRunStillCounts(): void {
		$this->store->startRun('alice', 'run2', [self::OTHER_SELECTION], 50);

		$this->trashPairs([self::identical()]);

		$this->assertSame([3, 4], $this->trashed);
		$this->assertSame(LogEntry::TRASHED, $this->store->logEntries('alice', 'run1')[2]->action ?? null);
	}

	/** @return array<string, array{\Closure(self): void, string}> */
	public static function copyChangedOrNotInScan(): array {
		$pair = static fn (self $test, bool $excluded, bool $notACopy): bool => $test->store->setPairFlags('alice', 3, $excluded, $notACopy);
		return [
			'the copy has another etag' => [static fn (self $test) => $test->reader->files[3] = new FileNow('etag-other', ''), 'copyChanged'],
			'the copy sidecar has another etag' => [static fn (self $test) => $test->reader->files[4] = new FileNow('etag-other', ''), 'copyChanged'],
			'the copy is gone' => [static function (self $test): void {
				unset($test->reader->files[3]);
			}, 'copyChanged'],
			'the copy was scanned at another etag' => [static fn (self $test) => $test->store->saveFiles('alice', [FileRow::listed(3, FileRow::COPY, 3, self::SELECTION, self::FOLDER . '/016-IMG_3107.jpg', 1, 'etag-scanned', FileRow::RENDERED)]), 'copyChanged'],
			'the pair is excluded' => [static fn (self $test) => $pair($test, true, false), 'notInScan'],
			'the pair is not a copy' => [static fn (self $test) => $pair($test, false, true), 'notInScan'],
			'the pair is of an older scan' => [static fn (self $test) => $test->store->savePair('alice', new PairRow(3, self::SELECTION, 'scan0', MatchRule::DocumentId, [1], null)), 'notInScan'],
			'the pair is edited' => [static fn (self $test) => $test->store->saveFiles('alice', [self::row(3, FileRow::COPY, 3, self::SELECTION, self::FOLDER . '/016-IMG_3107.jpg', FileRow::RENDERED, 'eeee')]), 'notInScan'],
			'the folder is not ticked' => [static fn (self $test) => $test->store->updateFolder('alice', self::SELECTION, false, null), 'notInScan'],
			'the match is ambiguous' => [static fn (self $test) => $test->store->savePair('alice', new PairRow(3, self::SELECTION, 'scan1', MatchRule::DocumentId, [1, 5], null)), 'notInScan'],
			'no original was found' => [static fn (self $test) => $test->store->savePair('alice', new PairRow(3, self::SELECTION, 'scan1', null, [], null)), 'notInScan'],
		];
	}

	// spec: SELFOLDERS-005.9
	/** @param \Closure(self): void $change */
	#[DataProvider('copyChangedOrNotInScan')]
	public function testACopyChangedOrNotInTheScanStays(\Closure $change, string $result): void {
		$change($this);

		$answer = $this->trashPairs([self::identical()]);

		$this->assertSame([[$result, $result]], self::results($answer));
		$this->assertSame([], $this->trashed);
	}

	// spec: SELFOLDERS-005.9
	public function testAnOriginalOtherThanTheScansIsNotInTheScan(): void {
		$pair = ['copy' => [['fileId' => 3, 'etag' => 'etag-3'], ['fileId' => 4, 'etag' => 'etag-4']], 'original' => ['fileId' => 5, 'etag' => 'etag-5']];

		$this->assertSame([['notInScan', 'notInScan']], self::results($this->trashPairs([$pair])));
		$this->assertSame([], $this->trashed);
	}

	// spec: SELFOLDERS-005.9
	public function testACopySentWithoutItsSidecarIsNotInTheScan(): void {
		$pair = ['copy' => [['fileId' => 3, 'etag' => 'etag-3']], 'original' => ['fileId' => 1, 'etag' => 'etag-1']];

		$this->assertSame([['notInScan']], self::results($this->trashPairs([$pair])));
		$this->assertSame([], $this->trashed);
	}

	/** @return array<string, array{mixed}> */
	public static function malformed(): array {
		$identical = self::identical();
		$file = ['fileId' => 9, 'etag' => 'etag-9'];
		return [
			'no pairs' => [[]],
			'pairs no list' => [['a' => $identical]],
			'a pair without copy' => [[['original' => $identical['original']]]],
			'a pair with no copy file' => [[['copy' => [], 'original' => $identical['original']]]],
			'a pair without original' => [[['copy' => $identical['copy']]]],
			'a file without etag' => [[['copy' => [['fileId' => 3]], 'original' => $identical['original']]]],
			'a file id no integer' => [[['copy' => [['fileId' => '3', 'etag' => 'etag-3']], 'original' => $identical['original']]]],
			'the original among the copies' => [[['copy' => [...$identical['copy'], $identical['original']], 'original' => $identical['original']]]],
			'the original among another pair\'s copies' => [[$identical, ['copy' => [['fileId' => 1, 'etag' => 'etag-1']], 'original' => ['fileId' => 5, 'etag' => 'etag-5']]]],
			'a copy file twice' => [[$identical, ['copy' => [['fileId' => 3, 'etag' => 'etag-3']], 'original' => ['fileId' => 5, 'etag' => 'etag-5']]]],
			'more than 500 files' => [[['copy' => array_map(static fn (int $id): array => ['fileId' => $id, 'etag' => "etag-$id"], range(10, 510)), 'original' => $file]]],
		];
	}

	// spec: SELFOLDERS-005.10
	#[DataProvider('malformed')]
	public function testAMalformedRequestIsRefusedAndTouchesNothing(mixed $pairs): void {
		try {
			$this->copyTrash()->trash($this->user(), $pairs);
			$this->fail('A malformed request must be refused');
		} catch (InvalidRequestException) {
			$this->assertSame([], $this->trashed);
			$this->assertSame([], $this->reader->hashed);
			$this->assertCount(2, $this->store->pairs('alice'));
		}
	}

	// spec: SELFOLDERS-005.10
	public function testTwoCopiesMaySendTheSameOriginal(): void {
		$this->store->saveFiles('alice', [self::row(7, FileRow::COPY, 7, self::SELECTION, self::FOLDER . '/017-IMG_3107.jpg', FileRow::RENDERED, self::IDENTICAL_HASH)]);
		$this->store->savePair('alice', new PairRow(7, self::SELECTION, 'scan1', MatchRule::ContentHash, [1], null));
		$this->reader->files[7] = new FileNow('etag-7', '');
		$this->nodes[7] = $this->file(7, '017-IMG_3107.jpg');

		$answer = $this->trashPairs([self::identical(), ['copy' => [['fileId' => 7, 'etag' => 'etag-7']], 'original' => ['fileId' => 1, 'etag' => 'etag-1']]]);

		$this->assertSame([['trashed', 'trashed'], ['trashed']], self::results($answer));
	}

	// spec: SELFOLDERS-001.7, SELFOLDERS-005.10
	public function testProtectedOriginalsRefuseTheStepAndTouchNothing(): void {
		$this->protectOriginals = 'yes';

		try {
			$this->trashPairs([self::identical()]);
			$this->fail('Protected originals must refuse the trash step');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->trashed);
			$this->assertSame([], $this->reader->hashed);
		}
	}

	// spec: SELFOLDERS-005.12
	public function testACopyTheTrashBinWouldNotKeepStaysAndIsNeverDeletedForGood(): void {
		$this->allowPermanentDelete = 'yes';
		$this->nodes[6] = $this->file(6, '022-IMG_3190.jpg', size: 5000);

		$answer = $this->trashPairs([self::reencoded()]);

		$this->assertSame([['tooLarge']], self::results($answer));
		$this->assertSame([], $this->trashed);
		$this->assertSame(0, $answer['freed']);
		$this->assertCount(2, $this->store->pairs('alice'));
	}

	// spec: SELFOLDERS-005.12
	public function testAFailedTrashKeepsThePairAndLogsNothing(): void {
		$this->nodes[3] = $this->file(3, '016-IMG_3107.jpg', failure: new \RuntimeException('disk'));

		$answer = $this->trashPairs([self::identical()]);

		$this->assertSame([['failed', 'skipped']], self::results($answer));
		$this->assertCount(2, $this->store->pairs('alice'));
		$this->assertCount(2, $this->store->logEntries('alice', 'run1'));
	}

	// spec: SELFOLDERS-005.4
	public function testACopyMovesRightAfterItsOwnCheckNotAfterTheChecksOfThePairsBehindIt(): void {
		$trashedAtSecondCheck = null;
		$this->reader->beforePixelHash = function () use (&$trashedAtSecondCheck): void {
			$trashedAtSecondCheck = $this->trashed;
			unset($this->reader->files[1]);
		};

		$answer = $this->trashPairs([self::identical(), self::reencoded()]);

		$this->assertSame([3, 4], $trashedAtSecondCheck);
		$this->assertSame([['trashed', 'trashed'], ['trashed']], self::results($answer));
		$this->assertSame(7200, $answer['freed']);
	}

	// spec: SELFOLDERS-005.5
	public function testAnOriginalThatVanishesWhileAnEarlierPairIsCheckedKeepsItsCopy(): void {
		$this->reader->beforePixelHash = function (): void {
			unset($this->reader->files[1]);
		};

		$answer = $this->trashPairs([self::reencoded(), self::identical()]);

		$this->assertSame([['trashed'], ['originalMissing', 'originalMissing']], self::results($answer));
		$this->assertSame([6], $this->trashed);
	}
}
