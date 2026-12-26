<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\ResolvedFolders;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** A folder step 2 moved a copy out of releases the duplicates lock once no copy in it waits, whatever the run log says about tags (SELFOLDERS-001.14, DUPLICATES-006.14). */
final class ResolvedFoldersTest extends TestCase {
	private const string FOLDER = '/Library/selektion-rom';

	/** The last scan covers folder 7 and lists nothing in it; run 1 tagged original 1 and step 2 trashed its copy 90. */
	private static function trashedOnce(): FakeScanStore {
		$store = new FakeScanStore();
		$store->startScan('alice', 'scan', [7 => self::FOLDER], 5);
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(1, 10)]);
		$store->logTags('alice', 'first', [new LogEntry(7, 90, [], LogEntry::TRASHED, 11, null)]);
		return $store;
	}

	/** The scan lists the copy in folder 7 and matched it to the original, or found none. */
	private static function matched(FakeScanStore $store, int $copyId, ?int $originalId, string $copyHash = 'aaaa'): void {
		$store->saveFiles('alice', [self::photo($copyId, FileRow::COPY, 7, self::FOLDER . "/$copyId.jpg", $copyHash)]);
		if ($originalId !== null) {
			$store->saveFiles('alice', [self::photo($originalId, FileRow::LIBRARY, null, "/Library/rome/$originalId.jpg", 'aaaa')]);
		}
		$store->savePair('alice', new PairRow($copyId, 7, 'scan', $originalId === null ? null : MatchRule::DocumentId, $originalId === null ? [] : [$originalId], null));
	}

	private static function photo(int $id, string $kind, ?int $folder, string $path, string $hash): FileRow {
		return FileRow::listed($id, $kind, $id, $folder, $path, 1, "etag-$id", FileRow::RENDERED)->withRead(new DocumentIds(), null, $hash);
	}

	private static function tagged(int $fileId, int $at): LogEntry {
		return new LogEntry(7, $fileId, ['Selektion/Rom'], LogEntry::TAGGED, $at, null);
	}

	/** Step 2 moved the copy: logged in the run that tagged its original, and dropped from the scan. */
	private static function trash(FakeScanStore $store, int $copyId, string $run, int $at): void {
		$store->logTags('alice', $run, [new LogEntry(7, $copyId, [], LogEntry::TRASHED, $at, null)]);
		$store->forgetCopies('alice', [$copyId]);
	}

	/** @return list<int> the released folders, every scanned one being in alice's files unless `$node` answers another */
	private function released(FakeScanStore $store, ?FakeLibraryFiles $files = null, ?\Closure $node = null, ?LoggerInterface $logger = null): array {
		$home = $this->createStub(Folder::class);
		$home->method('getFirstNodeById')->willReturnCallback($node ?? fn (): Folder => $this->createStub(Folder::class));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $home]]);
		return (new ResolvedFolders($store, $root, $files ?? new FakeLibraryFiles(), $logger ?? $this->createStub(LoggerInterface::class)))->released('alice');
	}

	/** The file cache holds photo 5 in folder 70, which the user sees or not. */
	private static function holding(string $name, bool $visible): FakeLibraryFiles {
		$files = new FakeLibraryFiles();
		$files->folders = [new LibraryFolder(7, '', 'e', Constants::PERMISSION_ALL)];
		if ($visible) {
			$files->folders[] = new LibraryFolder(70, '/sub', 'e', Constants::PERMISSION_ALL);
		}
		$files->everyPhoto = [['fileId' => 5, 'parent' => 70, 'name' => $name]];
		return $files;
	}

	// spec: DUPLICATES-006.14
	public function testAPhotoTheScanLeftOutAsHiddenOrDeniedKeepsTheFolderLocked(): void {
		$this->assertSame([7], $this->released(self::trashedOnce(), self::holding('x.jpg', true)), 'a photo added after the scan');

		$this->assertSame([], $this->released(self::trashedOnce(), self::holding('x.jpg', false)), 'in a folder the user does not see');
		$this->assertSame([], $this->released(self::trashedOnce(), self::holding('.x.jpg', true)), 'a hidden file');
	}

	// spec: DUPLICATES-006.14
	public function testAPhotoTheScanKnowsAndTheUserSettledDoesNotLockOnceItIsDenied(): void {
		$store = self::trashedOnce();
		self::matched($store, 5, 1);
		$store->setPairFlags('alice', 5, true, null);

		$this->assertSame([7], $this->released($store, self::holding('5.jpg', false)));
	}

	// spec: DUPLICATES-006.14
	public function testAFolderThatCannotBeReadStaysLocked(): void {
		$this->assertSame([], $this->released(self::trashedOnce(), node: static fn (): ?Folder => null), 'gone or denied');

		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('A selection folder could not be read, so its copies stay locked.', $this->callback(static fn (array $context): bool => $context['folderId'] === 7 && $context['exception'] instanceof NotPermittedException));
		$this->assertSame([], $this->released(self::trashedOnce(), node: static fn (): never => throw new NotPermittedException(), logger: $logger));
	}

	// spec: SELFOLDERS-001.14
	public function testEveryFolderWithATrashedCopyInAnyRunIsReleasedOnceNoCopyIsLeft(): void {
		$store = new FakeScanStore();
		$store->startScan('alice', 'scan', [7 => '/Library/a', 8 => '/Library/b', 9 => '/Library/c', 10 => '/Library/d'], 1);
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

		$this->assertSame([7, 9, 10], $this->released($store));
	}

	/** @return array<string, array{\Closure(FakeScanStore): void}> what step 1 sent, or not, since the first trash */
	public static function logsOfAWaitingCopy(): array {
		return [
			'a new copy of the original tagged before, and step 1 pressed again sends no row' => [static function (FakeScanStore $store): void {
				self::matched($store, 3, 1);
				$store->startRun('alice', 'second', [7], 20);
			}],
			'the second run stopped before it logged anything' => [static function (FakeScanStore $store): void {
				self::matched($store, 4, 2);
				$store->startRun('alice', 'second', [7], 20);
			}],
			'step 1 skipped the original without a tag' => [static function (FakeScanStore $store): void {
				self::matched($store, 4, 2);
				$store->startRun('alice', 'second', [7], 20);
				$store->logTags('alice', 'second', [new LogEntry(7, 2, ['Selektion/Rom'], LogEntry::SKIPPED, 20, null)]);
			}],
			'no second run started yet' => [static fn (FakeScanStore $store) => self::matched($store, 4, 2)],
			'the second run tagged the original' => [static function (FakeScanStore $store): void {
				self::matched($store, 4, 2);
				$store->startRun('alice', 'second', [7], 20);
				$store->logTags('alice', 'second', [self::tagged(2, 20)]);
			}],
			'step 2 stopped after one of two copies' => [static function (FakeScanStore $store): void {
				self::matched($store, 3, 1);
				self::matched($store, 4, 2);
				$store->startRun('alice', 'second', [7], 20);
				$store->logTags('alice', 'second', [self::tagged(2, 20)]);
				self::trash($store, 4, 'second', 21);
			}],
			'its tag was removed' => [static function (FakeScanStore $store): void {
				self::matched($store, 3, 1);
				$store->markRemoved('alice', [7], [1], 30);
			}],
			'the copy was edited, so step 2 does not move it' => [static fn (FakeScanStore $store) => self::matched($store, 4, 2, 'bbbb')],
		];
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	#[DataProvider('logsOfAWaitingCopy')]
	public function testAFolderStaysLockedWhileAMatchedCopyWaitsWhateverTheLogSays(\Closure $log): void {
		$store = self::trashedOnce();
		$this->assertSame([7], $this->released($store), 'released before the new copy');
		$log($store);

		$this->assertSame([], $this->released($store));
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testTheFolderIsReleasedOnceEveryCopyIsTrashed(): void {
		$store = self::trashedOnce();
		self::matched($store, 3, 1);
		self::matched($store, 4, 2);
		$store->startRun('alice', 'second', [7], 20);
		$store->logTags('alice', 'second', [self::tagged(2, 20)]);

		self::trash($store, 3, 'first', 30);
		$this->assertSame([], $this->released($store), 'copy 4 still waits');
		self::trash($store, 4, 'second', 31);
		$this->assertSame([7], $this->released($store));
	}

	/** @return array<string, array{\Closure(FakeScanStore): mixed}> */
	public static function copiesThatDoNotWait(): array {
		return [
			'excluded' => [static fn (FakeScanStore $store): bool => $store->setPairFlags('alice', 3, true, null)],
			'not a copy' => [static fn (FakeScanStore $store): bool => $store->setPairFlags('alice', 3, null, true)],
			'without an original' => [static fn (FakeScanStore $store) => self::matched($store, 3, null)],
		];
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	#[DataProvider('copiesThatDoNotWait')]
	public function testACopyTheUserSettledOrWithoutAnOriginalDoesNotLockTheFolder(\Closure $settle): void {
		$store = self::trashedOnce();
		self::matched($store, 3, 1);
		$this->assertSame([], $this->released($store));
		$settle($store);

		$this->assertSame([7], $this->released($store));
	}

	// spec: SELFOLDERS-001.14
	public function testAWaitingCopyLocksOnlyItsOwnFolder(): void {
		$store = self::trashedOnce();
		$store->startScan('alice', 'scan', [7 => self::FOLDER, 9 => '/Library/selektion-oslo'], 5);
		$store->logTags('alice', 'first', [new LogEntry(9, 91, [], LogEntry::TRASHED, 12, null)]);
		self::matched($store, 3, 1);

		$this->assertSame([9], $this->released($store));
	}

	// spec: SELFOLDERS-001.14, DUPLICATES-006.14
	public function testAFolderNeverTrashedStaysLockedAlsoWithoutAWaitingCopy(): void {
		$store = new FakeScanStore();
		$store->startScan('alice', 'scan', [7 => self::FOLDER], 5);
		self::matched($store, 3, 1);
		$store->startRun('alice', 'first', [7], 10);
		$store->logTags('alice', 'first', [self::tagged(1, 10)]);
		$this->assertSame([], $this->released($store));

		$store->setPairFlags('alice', 3, true, null);
		$this->assertSame([], $this->released($store));
	}

	// spec: SELFOLDERS-001.14
	public function testTheFolderStaysLockedWhileTheLastScanDoesNotKnowItsCopies(): void {
		$store = self::trashedOnce();
		$store->saveFiles('alice', [self::photo(3, FileRow::COPY, 7, self::FOLDER . '/3.jpg', 'aaaa')]);
		$this->assertSame([], $this->released($store), 'copy 3 is listed but not matched yet');

		$store->startScan('alice', 'other', [8 => '/Library/selektion-oslo'], 40);
		$store->replaceFiles('alice', []);
		$this->assertSame([], $this->released($store), 'the last scan left folder 7 out');
	}

	// spec: SELFOLDERS-001.14
	public function testNoRunReleasesNothing(): void {
		$this->assertSame([], $this->released(new FakeScanStore()));
	}
}
