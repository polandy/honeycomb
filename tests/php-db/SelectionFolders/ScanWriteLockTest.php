<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\DbTests\DbTestCase;
use OCA\Honeycomb\DbTests\ProbesWriteLock;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\ReadAheadMapper;
use OCA\Honeycomb\SelectionFolders\SelectionFoldersMapper;
use OCP\IDBConnection;
use PHPUnit\Framework\Attributes\DataProvider;

/** Every transaction of the selection folders takes SQLite's write lock with its first statement (ProbesWriteLock). */
final class ScanWriteLockTest extends DbTestCase {
	use ProbesWriteLock;

	private static function photo(int $fileId, string $etag = 'e'): FileRow {
		return FileRow::listed($fileId, FileRow::LIBRARY, $fileId, null, "/P/$fileId.jpg", 10, $etag, FileRow::RENDERED);
	}

	// spec: SELFOLDERS-002.37
	public function testAListingAgainTakesTheWriteLockFirstAndKeepsTheReadValues(): void {
		$this->requireSqlite();
		$stored = new SelectionFoldersMapper($this->db);
		$read = self::photo(1)->withRead(new DocumentIds(['did:a']), null, str_repeat('a', 64));
		$stored->replaceFiles('anna', [self::photo(1), self::photo(2)]);
		$stored->saveFiles('anna', [$read]);

		(new SelectionFoldersMapper($this->probedConnection()))->replaceFiles('anna', [self::photo(1), self::photo(2, 'changed'), self::photo(3)]);

		$this->assertTrue($this->lockedAfterFirstStatement);
		$this->assertEquals([$read, self::photo(2, 'changed'), self::photo(3)], $stored->files('anna'));
	}

	// spec: SELFOLDERS-002.37
	public function testAScanAgainTakesTheWriteLockFirstAndKeepsTheChoices(): void {
		$this->requireSqlite();
		$stored = new SelectionFoldersMapper($this->db);
		$stored->startScan('anna', 'scan1', [100 => '/a', 200 => '/b'], 50);
		$stored->updateFolder('anna', 100, false, 'Asia 2009');

		(new SelectionFoldersMapper($this->probedConnection()))->startScan('anna', 'scan2', [100 => '/a', 300 => '/c'], 70);

		$this->assertTrue($this->lockedAfterFirstStatement);
		$this->assertEquals([new FolderRow(100, '/a', false, 'Asia 2009', 'scan2', 'copies', 70, null, false, null, 70), new FolderRow(300, '/c', true, null, 'scan2', 'copies', 70, null, false, null, 70)], $stored->folders('anna'));
	}

	/** @return iterable<string, array{\Closure(IDBConnection): void}> */
	public static function transactions(): iterable {
		yield 'a first listing' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->replaceFiles('anna', [self::photo(1)])];
		yield 'an empty listing' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->replaceFiles('anna', [])];
		yield 'a first scan' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->startScan('anna', 'scan1', [100 => '/a'], 50)];
		yield 'the read values' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->saveFiles('anna', [self::photo(1)])];
		yield 'the run log' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->logTags('anna', 'run1', [new LogEntry(100, 1, ['Selektion/Rome'], LogEntry::TAGGED, 50, null)])];
		yield 'the trashed copies' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->forgetCopies('anna', [1])];
		yield 'a trashed folder' => [static fn (IDBConnection $db) => (new SelectionFoldersMapper($db))->forgetFolder('anna', 100)];
		yield 'the values read ahead' => [static fn (IDBConnection $db) => (new ReadAheadMapper($db))->save('anna', [self::photo(1)])];
	}

	/** @param \Closure(IDBConnection): void $write */
	// spec: SELFOLDERS-002.37
	#[DataProvider('transactions')]
	public function testEveryTransactionTakesTheWriteLockFirst(\Closure $write): void {
		$this->requireSqlite();

		$write($this->probedConnection());

		$this->assertTrue($this->lockedAfterFirstStatement);
	}
}
