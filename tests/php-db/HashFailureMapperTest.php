<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\HashFailureMapper;
use OCA\Honeycomb\Domain\HashKind;

/** The hash failures table, one row per file and kind of hash for every user (ADR 0110). */
final class HashFailureMapperTest extends DbTestCase {
	/** More file ids than one `IN` list takes. */
	private const int BEYOND_CHUNK = 2_500;

	private HashFailureMapper $failures;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->failures = new HashFailureMapper($this->db);
	}

	// spec: DUPLICATES-001.7, DUPLICATES-001.10
	public function testKeepsOneEtagPerFileAndKindAndANewFailureReplacesIt(): void {
		$this->failures->record(HashKind::Visual, 7, 'etag-a');
		$this->failures->record(HashKind::Content, 7, 'etag-a');
		$this->failures->record(HashKind::Visual, 8, 'etag-8');

		$this->failures->record(HashKind::Visual, 7, 'etag-b');

		$this->assertSame([7 => 'etag-b', 8 => 'etag-8'], $this->failures->find(HashKind::Visual, [7, 8, 9]));
		$this->assertSame([7 => 'etag-a'], $this->failures->find(HashKind::Content, [7, 8, 9]));
		$this->assertSame(3, count($this->failures->fileIdsAfter(0, 10)));
	}

	public function testFindsMoreFileIdsThanOneInListTakes(): void {
		$fileIds = range(1, self::BEYOND_CHUNK);
		foreach ($fileIds as $fileId) {
			$this->failures->record(HashKind::Visual, $fileId, "etag-$fileId");
		}

		$found = $this->failures->find(HashKind::Visual, $fileIds);

		$this->assertSame($fileIds, array_keys($found));
		$this->assertSame('etag-' . self::BEYOND_CHUNK, $found[self::BEYOND_CHUNK]);
	}

	public function testFindsNothingForNoFileIds(): void {
		$this->failures->record(HashKind::Visual, 7, 'etag-7');

		$this->assertSame([], $this->failures->find(HashKind::Visual, []));
	}

	// spec: DUPLICATES-001.9
	public function testCarriesBothKindsOverToTheMovedFile(): void {
		$this->failures->record(HashKind::Visual, 7, 'etag-7');
		$this->failures->record(HashKind::Content, 7, 'etag-7');

		$this->failures->carryOver(7, 20);

		$this->assertSame([20 => 'etag-7'], $this->failures->find(HashKind::Visual, [7, 20]));
		$this->assertSame([20 => 'etag-7'], $this->failures->find(HashKind::Content, [7, 20]));
	}

	// spec: DUPLICATES-001.9
	public function testPagesAndDeletesTheRowsByRowId(): void {
		foreach ([7, 8, 9] as $fileId) {
			$this->failures->record(HashKind::Visual, $fileId, "etag-$fileId");
		}
		$all = $this->failures->fileIdsAfter(0, 10);
		$this->assertSame([7, 8, 9], array_values($all));
		$rowIds = array_keys($all);

		$this->assertSame(2, $this->failures->deleteRows([$rowIds[0], $rowIds[2]]));
		$this->assertSame([8 => 'etag-8'], $this->failures->find(HashKind::Visual, [7, 8, 9]));
	}

	// spec: DUPLICATES-001.9
	public function testClearsEveryRow(): void {
		$this->failures->record(HashKind::Visual, 7, 'etag-7');
		$this->failures->record(HashKind::Content, 8, 'etag-8');

		$this->assertSame(2, $this->failures->clearAll());
		$this->assertSame([], $this->failures->find(HashKind::Visual, [7, 8]));
	}
}
