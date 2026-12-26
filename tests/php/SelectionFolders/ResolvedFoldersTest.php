<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\ResolvedFolders;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** A folder step 2 moved a copy out of releases the duplicates lock, unless a copy tagged since still waits for step 2 (SELFOLDERS-001.14, DUPLICATES-006.14). */
final class ResolvedFoldersTest extends TestCase {
	// spec: SELFOLDERS-001.14
	public function testEveryFolderWithATrashedCopyInAnyRunIsReleased(): void {
		$store = new FakeScanStore();
		$store->startRun('alice', 'old', [7], 1);
		$store->logTags('alice', 'old', [new LogEntry(7, 70, [], LogEntry::TRASHED, 1, null)]);
		$store->startRun('alice', 'new', [8, 9, 10], 2);
		$store->logTags('alice', 'new', [
			new LogEntry(8, 80, ['Selektion/Rom'], LogEntry::TAGGED, 2, null),
			new LogEntry(9, 90, [], LogEntry::TRASHED, 2, null),
			new LogEntry(9, 91, [], LogEntry::TRASHED, 2, null),
			new LogEntry(10, 100, [], LogEntry::TRASHED, 2, null),
		]);
		$store->startRun('bob', 'other', [11], 2);
		$store->logTags('bob', 'other', [new LogEntry(11, 110, [], LogEntry::TRASHED, 2, null)]);

		$this->assertSame([7, 9, 10], (new ResolvedFolders($store))->released('alice'));
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testACopyTrashedUnderAnOlderRunReleasesItsFolder(): void {
		$store = new FakeScanStore();
		$store->startRun('alice', 'first', [7], 1);
		$store->logTags('alice', 'first', [new LogEntry(7, 1, ['Selektion/Rom'], LogEntry::TAGGED, 1, null)]);
		$store->startRun('alice', 'second', [7], 2);
		$store->logTags('alice', 'first', [new LogEntry(7, 70, [], LogEntry::TRASHED, 3, null)]);

		$this->assertSame([7], (new ResolvedFolders($store))->released('alice'));
	}

	/** Folder 7: a copy trashed in run 1, then run 2 tagged original 1, whose identical copy 3 waits for step 2. */
	private static function waiting(): FakeScanStore {
		$store = self::scanned();
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(9, 10), new LogEntry(7, 90, [], LogEntry::TRASHED, 11, null)]);
		$store->startRun('alice', 'second', [7], 20);
		$store->logTags('alice', 'second', [self::tagged(1, 20)]);
		return $store;
	}

	/** Folder 7 with copy 3, identical to original 1, matched. */
	private static function scanned(string $copyHash = 'aaaa'): FakeScanStore {
		$store = new FakeScanStore();
		$store->startScan('alice', 'scan', [7 => '/Library/selektion-rom'], 5);
		$store->saveFiles('alice', [self::photo(1, FileRow::LIBRARY, null, '/Library/rome/IMG_1.jpg', 'aaaa'), self::photo(3, FileRow::COPY, 7, '/Library/selektion-rom/01-IMG_1.jpg', $copyHash)]);
		$store->savePair('alice', new PairRow(3, 7, 'scan', MatchRule::DocumentId, [1], null));
		return $store;
	}

	private static function photo(int $id, string $kind, ?int $folder, string $path, string $hash): FileRow {
		return FileRow::listed($id, $kind, $id, $folder, $path, 1, "etag-$id", FileRow::RENDERED)->withRead(new DocumentIds(), null, $hash);
	}

	private static function tagged(int $fileId, int $at): LogEntry {
		return new LogEntry(7, $fileId, ['Selektion/Rom'], LogEntry::TAGGED, $at, null);
	}

	/** @return list<int> */
	private static function released(FakeScanStore $store): array {
		return (new ResolvedFolders($store))->released('alice');
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testACopyTaggedAfterTheLastTrashThatWaitsForStepTwoKeepsTheFolderLocked(): void {
		$this->assertSame([], self::released(self::waiting()));
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testANewCopyOfAnOriginalTaggedBeforeWaitsOnceStepOneHandledItAgain(): void {
		$store = self::scanned();
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(1, 10), new LogEntry(7, 90, [], LogEntry::TRASHED, 11, null)]);
		$store->startRun('alice', 'second', [7], 20);
		$store->logTags('alice', 'second', [new LogEntry(7, 1, ['Selektion/Rom'], LogEntry::SKIPPED, 20, null)]);

		$this->assertSame([], self::released($store));
	}

	/** @return array<string, array{\Closure(FakeScanStore): void}> */
	public static function settled(): array {
		return [
			'trashed under the older run' => [static function (FakeScanStore $store): void {
				$store->logTags('alice', 'first', [new LogEntry(7, 3, [], LogEntry::TRASHED, 30, null)]);
				$store->forgetCopies('alice', [3]);
			}],
			'excluded' => [static fn (FakeScanStore $store): bool => $store->setPairFlags('alice', 3, true, null)],
			'not a copy' => [static fn (FakeScanStore $store): bool => $store->setPairFlags('alice', 3, null, true)],
			'its tag removed' => [static fn (FakeScanStore $store) => $store->markRemoved('alice', [7], [1], 30)],
			'its tag removed after step 1 found it tagged again' => [static function (FakeScanStore $store): void {
				$store->logTags('alice', 'second', [new LogEntry(7, 1, ['Selektion/Rom'], LogEntry::SKIPPED, 25, null)]);
				$store->markRemoved('alice', [7], [1], 30);
			}],
			'edited, which step 2 never moves' => [static fn (FakeScanStore $store) => $store->saveFiles('alice', [self::photo(3, FileRow::COPY, 7, '/Library/selektion-rom/01-IMG_1.jpg', 'bbbb')])],
			'gone from the folder' => [static fn (FakeScanStore $store) => $store->forgetCopies('alice', [3])],
		];
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	#[DataProvider('settled')]
	public function testTheFolderIsReleasedOnceEveryCopyTaggedSinceIsSettled(\Closure $settle): void {
		$store = self::waiting();
		$settle($store);

		$this->assertSame([7], self::released($store));
	}

	// spec: SELFOLDERS-001.14
	public function testOneSettledCopyDoesNotReleaseAFolderWhoseOtherCopyWaits(): void {
		$store = self::waiting();
		$store->saveFiles('alice', [self::photo(2, FileRow::LIBRARY, null, '/Library/rome/IMG_2.jpg', 'cccc'), self::photo(4, FileRow::COPY, 7, '/Library/selektion-rom/02-IMG_2.jpg', 'cccc')]);
		$store->savePair('alice', new PairRow(4, 7, 'scan', MatchRule::DocumentId, [2], null));
		$store->logTags('alice', 'second', [self::tagged(2, 21)]);
		$store->setPairFlags('alice', 3, true, null);

		$this->assertSame([], self::released($store));
	}

	// spec: SELFOLDERS-001.14
	public function testACopyTaggedBeforeTheLastTrashDoesNotLockTheFolder(): void {
		$store = self::scanned();
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(1, 10), new LogEntry(7, 90, [], LogEntry::TRASHED, 11, null)]);

		$this->assertSame([7], self::released($store));
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testAFolderNeverTrashedStaysLockedAlsoWithoutAWaitingCopy(): void {
		$store = self::scanned();
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(1, 10)]);
		$this->assertSame([], self::released($store));

		$store->setPairFlags('alice', 3, true, null);
		$this->assertSame([], self::released($store));
	}

	// spec: SELFOLDERS-001.14
	public function testTheFolderStaysLockedWhileTheScanDoesNotKnowItsCopies(): void {
		$store = self::waiting();
		$store->keepPairs('alice', []);
		$this->assertSame([], self::released($store), 'copy 3 is listed but not matched yet');

		$store->startScan('alice', 'other', [8 => '/Library/selektion-oslo'], 40);
		$store->replaceFiles('alice', []);
		$this->assertSame([], self::released($store), 'the last scan left folder 7 out');
	}

	// spec: SELFOLDERS-001.14
	public function testNoRunReleasesNothing(): void {
		$this->assertSame([], (new ResolvedFolders(new FakeScanStore()))->released('alice'));
	}
}
