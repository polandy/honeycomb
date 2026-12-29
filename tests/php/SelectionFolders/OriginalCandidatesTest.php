<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\OriginalCandidates;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Which library rows the reading ahead keeps for the match (SELFOLDERS-002.45). */
final class OriginalCandidatesTest extends TestCase {
	private static function row(int $fileId, int $pictureId, string $role, DocumentIds $ids = new DocumentIds(), ?ExifKey $exif = null, ?string $hash = null): FileRow {
		return FileRow::listed($fileId, FileRow::LIBRARY, $pictureId, null, "/P/$fileId", 10, "e$fileId", $role)->withRead($ids, $exif, $hash);
	}

	private static function key(?string $subSec, string $model = 'Body'): ExifKey {
		return new ExifKey('2019:07:01 10:00:00', $subSec, 'Maker', $model);
	}

	/** @return array<string, array{DocumentIds, ?ExifKey, ?string, list<int>}> what the sidecar of picture 1 holds, the key and the hash of its photo, and the rows kept */
	public static function values(): array {
		return [
			'the document id' => [new DocumentIds(['did:copy']), null, null, [1, 2]],
			'the id the copy derives from' => [new DocumentIds(['did:source']), null, null, [1, 2]],
			'the original id' => [new DocumentIds([], [], ['did:first']), null, null, [1, 2]],
			'the content hash' => [new DocumentIds(), null, 'same', [1, 2]],
			'the EXIF key with other subseconds' => [new DocumentIds(), self::key('99'), null, [1, 2]],
			'an id only its source has' => [new DocumentIds([], ['did:copy']), null, null, []],
			'another camera' => [new DocumentIds(), self::key(null, 'Other'), 'other', []],
		];
	}

	/** @param list<int> $kept */
	// spec: SELFOLDERS-002.45
	#[DataProvider('values')]
	public function testAPictureIsKeptWholeWhenOneOfItsFilesSharesAValueWithACopy(DocumentIds $ids, ?ExifKey $exif, ?string $hash, array $kept): void {
		$copy = self::row(9, 9, FileRow::RENDERED, new DocumentIds(['did:copy'], ['did:source'], ['did:first']), self::key('12'), 'same');
		$rows = [self::row(1, 1, FileRow::RENDERED, exif: $exif, hash: $hash), self::row(2, 1, FileRow::SIDECAR, $ids), self::row(3, 3, FileRow::RAW, new DocumentIds(['did:else']))];

		$this->assertSame($kept, array_map(static fn (FileRow $row): int => $row->fileId, (new OriginalCandidates([$copy]))->of($rows)));
	}

	// spec: SELFOLDERS-002.45
	public function testCopiesWithoutAnyValueKeepNothing(): void {
		$this->assertSame([], (new OriginalCandidates([self::row(9, 9, FileRow::RENDERED)]))->of([self::row(1, 1, FileRow::RENDERED)]));
	}
}
