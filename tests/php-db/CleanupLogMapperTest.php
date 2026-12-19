<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\CleanupLogMapper;
use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;

/** The duplicates cleanup log against a real database (DUPLICATES-006, ADR 0122). */
final class CleanupLogMapperTest extends DbTestCase {
	private CleanupLogMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new CleanupLogMapper($this->db);
	}

	private static function entry(string $run, int $fileId, int $at): CleanupEntry {
		return new CleanupEntry($run, $fileId, $fileId, 9, 'Photos/Backup', 100 * $fileId, $at);
	}

	// spec: DUPLICATES-006.17
	public function testARunReadsBackInTheOrderStoredWithItsFolderAndSize(): void {
		$this->mapper->record('alice', [self::entry('runaaaaaaaaaaaaa', 3, 100), self::entry('runaaaaaaaaaaaaa', 4, 100), self::entry('runbbbbbbbbbbbbb', 5, 200)]);
		$this->mapper->record('bob', [self::entry('runaaaaaaaaaaaaa', 6, 100)]);

		$run = $this->mapper->run('alice', 'runaaaaaaaaaaaaa');

		$this->assertSame([3, 4], array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $run));
		$this->assertSame(['Photos/Backup', 9, 300, CleanupState::Trashed], [$run[0]->folder, $run[0]->folderId, $run[0]->bytes, $run[0]->state]);
		$this->assertSame([5, 3, 4], array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $this->mapper->since('alice', 0)));
		$this->assertSame([5], array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $this->mapper->since('alice', 150)));
	}

	// spec: DUPLICATES-006.19
	public function testMarkSetsTheStateOfTheUsersEntriesOnly(): void {
		$this->mapper->record('alice', [self::entry('runaaaaaaaaaaaaa', 3, 100), self::entry('runaaaaaaaaaaaaa', 4, 100)]);
		$this->mapper->record('bob', [self::entry('runaaaaaaaaaaaaa', 3, 100)]);
		$first = $this->mapper->run('alice', 'runaaaaaaaaaaaaa')[0] ?? null;
		$bobs = $this->mapper->run('bob', 'runaaaaaaaaaaaaa')[0] ?? null;
		$this->assertNotNull($first);
		$this->assertNotNull($bobs);

		$this->mapper->mark('alice', [$first->id, $bobs->id], CleanupState::Gone);

		$this->assertSame([CleanupState::Gone, CleanupState::Trashed], array_map(static fn (CleanupEntry $entry): CleanupState => $entry->state, $this->mapper->run('alice', 'runaaaaaaaaaaaaa')));
		$this->assertSame(CleanupState::Trashed, $this->mapper->run('bob', 'runaaaaaaaaaaaaa')[0]->state);
	}

	// spec: DUPLICATES-006.17
	public function testForgetBeforeDropsOnlyTheUsersOlderEntries(): void {
		$this->mapper->record('alice', [self::entry('runaaaaaaaaaaaaa', 3, 100), self::entry('runbbbbbbbbbbbbb', 4, 300)]);
		$this->mapper->record('bob', [self::entry('runaaaaaaaaaaaaa', 5, 100)]);

		$this->mapper->forgetBefore('alice', 200);

		$this->assertSame([4], array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $this->mapper->since('alice', 0)));
		$this->assertCount(1, $this->mapper->since('bob', 0));
	}

	public function testForgetUserRemovesOnlyThatUsersRows(): void {
		$this->mapper->record('alice', [self::entry('runaaaaaaaaaaaaa', 3, 100)]);
		$this->mapper->record('bob', [self::entry('runaaaaaaaaaaaaa', 3, 100)]);

		$this->mapper->forgetUser('alice');

		$this->assertSame([], $this->mapper->since('alice', 0));
		$this->assertCount(1, $this->mapper->since('bob', 0));
	}
}
