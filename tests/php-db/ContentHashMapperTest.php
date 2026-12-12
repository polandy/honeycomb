<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\ContentHashMapper;
use OCA\Honeycomb\Domain\ContentHash;

/** The content hashes table, one row per file for every user (ADR 0097). */
final class ContentHashMapperTest extends DbTestCase {
	/** More file ids than one `IN` list takes. */
	private const int BEYOND_CHUNK = 2_500;
	/** Larger than a 32-bit integer, as a video or a large TIFF can be. */
	private const int LARGE_SIZE = 5_000_000_000;

	private ContentHashMapper $hashes;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->hashes = new ContentHashMapper($this->db);
	}

	private static function row(int $fileId, string $etag = '', int $size = 100): ContentHash {
		return new ContentHash($fileId, $etag === '' ? "etag-$fileId" : $etag, $size, hash('sha256', "file $fileId"));
	}

	/** @param list<int> $fileIds */
	private function save(array $fileIds): void {
		$this->hashes->replace(array_map(static fn (int $fileId): ContentHash => self::row($fileId), $fileIds));
	}

	// spec: DUPLICATES-001.2, DUPLICATES-001.3
	public function testKeepsEveryFieldAndReplacesTheRowOfTheSameFile(): void {
		$this->save([7, 8]);

		$this->hashes->replace([self::row(7, 'etag-new', self::LARGE_SIZE)]);

		$this->assertEquals([7 => self::row(7, 'etag-new', self::LARGE_SIZE), 8 => self::row(8)], $this->hashes->find([7, 8, 9]));
	}

	public function testFindsAndReplacesMoreFileIdsThanOneInListTakes(): void {
		$fileIds = range(1, self::BEYOND_CHUNK);
		$this->save(array_reverse($fileIds));
		$this->save($fileIds);

		$this->assertSame($fileIds, array_keys($this->hashes->find($fileIds)));
	}

	// spec: DUPLICATES-001.9
	public function testCarriesTheRowOverToTheMovedFile(): void {
		$this->save([7]);

		$this->hashes->carryOver(7, 20);

		$this->assertEquals([20 => new ContentHash(20, 'etag-7', 100, self::row(7)->sha256)], $this->hashes->find([7, 20]));
	}

	// spec: DUPLICATES-001.9
	public function testPagesAndDeletesTheRowsByRowId(): void {
		$this->save([7, 8, 9]);
		$all = $this->hashes->fileIdsAfter(0, 10);
		$this->assertSame([7, 8, 9], array_values($all));
		$rowIds = array_keys($all);

		$this->assertSame(2, $this->hashes->deleteRows([$rowIds[0], $rowIds[2]]));
		$this->assertSame([8], array_keys($this->hashes->find([7, 8, 9])));
	}

	// spec: DUPLICATES-001.9
	public function testClearsEveryRow(): void {
		$this->save([7, 8]);

		$this->assertSame(2, $this->hashes->clearAll());
		$this->assertSame([], $this->hashes->find([7, 8]));
	}
}
