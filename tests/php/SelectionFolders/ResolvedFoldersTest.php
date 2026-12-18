<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\ResolvedFolders;
use PHPUnit\Framework\TestCase;

/** The folders the latest tag run resolved release the duplicates lock (SELFOLDERS-001.14, DUPLICATES-006.14). */
final class ResolvedFoldersTest extends TestCase {
	// spec: SELFOLDERS-001.14
	public function testOnlyAFolderWithATrashedCopyInTheLatestRunIsReleased(): void {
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

		$this->assertSame([9, 10], (new ResolvedFolders($store))->released('alice'));
	}

	// spec: SELFOLDERS-001.14
	public function testNoRunReleasesNothing(): void {
		$this->assertSame([], (new ResolvedFolders(new FakeScanStore()))->released('alice'));
	}
}
