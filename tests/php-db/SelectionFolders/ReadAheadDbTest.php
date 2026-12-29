<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\DbTests\DbTestCase;
use OCA\Honeycomb\DbTests\QueryCounter;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\ReadAheadMapper;
use OCA\Honeycomb\SelectionFolders\ReadNeed;
use OCA\Honeycomb\SelectionFolders\SearchLevels;
use OCA\Honeycomb\SelectionFolders\SelectionFoldersMapper;
use OCP\IConfig;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/** The table of what was read ahead, and the reads of a scan chunk, on a real database (SELFOLDERS-002.30 to 002.35, ADR 0131). */
final class ReadAheadDbTest extends DbTestCase {
	private function ahead(): ReadAheadMapper {
		return new ReadAheadMapper($this->db);
	}

	private function scans(): SelectionFoldersMapper {
		return new SelectionFoldersMapper($this->db);
	}

	private static function library(int $fileId, string $path, int $size = 10, string $role = FileRow::RENDERED): FileRow {
		return FileRow::listed($fileId, FileRow::LIBRARY, $fileId, null, $path, $size, "e$fileId", $role);
	}

	private static function copy(int $fileId, string $path, int $size = 10): FileRow {
		return FileRow::listed($fileId, FileRow::COPY, $fileId, 100, $path, $size, "e$fileId", FileRow::RENDERED);
	}

	private static function read(FileRow $row, ?string $hash = null): FileRow {
		return $row->withRead(new DocumentIds(["did:{$row->fileId}"], ['did:d'], ['did:o']), new ExifKey('2009:05:01 10:00:00', '12', 'Maker', 'Body One'), $hash);
	}

	// spec: SELFOLDERS-002.30
	public function testTheValuesReadAheadFillAListedRowOfTheSameEtagOnly(): void {
		$row = self::library(1, '/P/a.jpg');
		$read = self::read($row, str_repeat('a', 64))->withPixelHash('3:' . str_repeat('b', 43) . '=');
		$this->ahead()->save('anna', [$read]);

		$this->assertEquals([$read], $this->scans()->filled('anna', [$row]));
		$changed = FileRow::listed(1, FileRow::LIBRARY, 1, null, '/P/a.jpg', 10, 'changed', FileRow::RENDERED);
		$this->assertEquals([$changed], $this->scans()->filled('anna', [$changed]));
	}

	/** @return array<string, array{string}> */
	public static function earlierHashes(): array {
		return ['without the orientation' => [str_repeat('b', 64)], 'not counted' => ['2:' . str_repeat('b', 43) . '='], 'an open try' => ['2:tried']];
	}

	// spec: SELFOLDERS-002.38, SELFOLDERS-002.47
	#[DataProvider('earlierHashes')]
	public function testAPixelHashOfAnEarlierFormatIsTakenAgain(string $earlier): void {
		$row = self::library(1, '/P/a.jpg');
		$undecodable = self::library(2, '/P/b.jpg');
		$read = self::read($row, str_repeat('a', 64));
		$this->ahead()->save('anna', [$read->withPixelHash($earlier), self::read($undecodable)->withPixelHash(null)]);
		$this->scans()->replaceFiles('anna', [$row]);
		$this->scans()->saveFiles('anna', [$read->withPixelHash($earlier)]);

		$stale = $this->ahead()->find('anna', [1])[1];
		$this->assertSame([false, null, str_repeat('a', 64)], [$stale->hasPixelHash(), $stale->pixelHash, $stale->contentHash]);
		$this->assertTrue($this->ahead()->find('anna', [2])[2]->hasPixelHash());
		$this->assertEquals([$read], $this->scans()->files('anna'));
	}

	// spec: SELFOLDERS-002.46
	public function testATryWrittenBeforeAPhotoIsDecodedOutlivesTheProcessInBothTables(): void {
		$tried = self::read(self::library(1, '/P/a.jpg'))->withPixelTry();
		$this->ahead()->save('anna', [$tried]);
		$this->assertTrue($this->ahead()->find('anna', [1])[1]->isPixelTryOpen());
		$this->scans()->replaceFiles('anna', [self::library(1, '/P/a.jpg')]);
		$this->assertFalse($this->scans()->files('anna')[0]->hasPixelHash());

		$this->scans()->saveFiles('anna', [$tried]);
		$this->assertEquals([$tried], $this->scans()->files('anna'));
	}

	// spec: SELFOLDERS-002.46
	public function testAStartedScanForgetsAMissingPixelHashButNotAnOpenTry(): void {
		$listed = [self::library(1, '/P/a.jpg'), self::library(2, '/P/b.jpg')];
		$this->scans()->replaceFiles('anna', $listed);
		$this->scans()->saveFiles('anna', [self::read($listed[0])->withPixelHash(null), self::read($listed[1])->withPixelTry()]);

		$this->scans()->replaceFiles('anna', $listed);

		$this->assertEquals([self::read($listed[0]), self::read($listed[1])->withPixelTry()], $this->scans()->files('anna'));
	}

	// spec: SELFOLDERS-002.30
	public function testAStartedScanHoldsWhatWasReadAheadAndKeepsItsOwnValues(): void {
		$scanned = self::read(self::library(1, '/P/a.jpg'), str_repeat('1', 64));
		$listed = [self::library(1, '/P/a.jpg'), self::library(2, '/P/b.jpg'), self::library(3, '/P/c.jpg'), self::copy(4, '/S/d.jpg')];
		$this->scans()->replaceFiles('anna', [self::library(1, '/P/a.jpg'), self::library(9, '/P/gone.jpg')]);
		$this->scans()->saveFiles('anna', [$scanned]);
		$this->ahead()->save('anna', [self::read($listed[0], str_repeat('2', 64)), self::read($listed[1]), $listed[2]->withRead(new DocumentIds(), null, null, true)]);

		$this->scans()->replaceFiles('anna', $listed);

		$this->assertEquals([$scanned, self::read($listed[1]), $listed[2], $listed[3]], $this->scans()->files('anna'));
	}

	// spec: SELFOLDERS-002.32, SELFOLDERS-002.33
	public function testRowsAreReplacedDroppedAndForgottenPerUser(): void {
		$ahead = $this->ahead();
		$rows = [self::library(1, '/P/a.jpg'), self::library(2, '/P/b.jpg')];
		$ahead->save('anna', array_map(static fn (FileRow $row): FileRow => self::read($row), $rows));
		$ahead->save('bert', [self::read($rows[0])]);
		$ahead->save('anna', [$rows[0]->withRead(new DocumentIds(), null, null, true)]);

		$this->assertSame([1, 2], $ahead->fileIds('anna', 0, 10));
		$this->assertTrue($ahead->find('anna', [1])[1]->unreadable);
		$this->assertTrue($ahead->find('anna', [1])[1]->isRead());
		$this->assertFalse($ahead->find('bert', [1])[1]->unreadable);
		$this->assertSame([2], array_keys($ahead->find('anna', [2, 3])));

		$ahead->drop('anna', [1]);
		$this->assertSame([2], $ahead->fileIds('anna', 0, 10));
		$ahead->forgetUser('anna');
		$this->assertSame([], $ahead->fileIds('anna', 0, 10));
		$this->assertSame([1], $ahead->fileIds('bert', 0, 10));
	}

	// spec: SELFOLDERS-002.45
	public function testTheFileIdsComeAPageAtATimeInTheirOrder(): void {
		$this->ahead()->save('anna', array_map(static fn (int $id): FileRow => self::read(self::library($id, "/P/$id.jpg")), [12, 3, 7, 100]));
		$this->ahead()->save('bert', [self::read(self::library(5, '/P/5.jpg'))]);

		$this->assertSame([[3, 7], [12, 100], []], [$this->ahead()->fileIds('anna', 0, 2), $this->ahead()->fileIds('anna', 7, 2), $this->ahead()->fileIds('anna', 100, 2)]);
	}

	// spec: SELFOLDERS-002.35
	public function testAPassReadsOnlyTheRowsBelowItsFoldersWhateverTheirNames(): void {
		$rows = [
			self::copy(1, '/Trips/100%_a/Selektion/x.jpg', 77),
			self::library(2, '/Trips/100%_a/Day/a.jpg'),
			self::library(3, '/Trips/100%_A/Day/b.jpg'),
			self::library(4, '/Trips/100xya/Day/c.jpg'),
			self::library(5, '/Trips/100%_ab/d.jpg'),
			self::library(6, '/Trips/100%_a/Día/e.jpg', 77),
			self::library(7, '/Trips/100%_a/Day/f.jpg', 77),
			self::library(8, '/Trips/100%_a/Day/g.xmp', 77, FileRow::SIDECAR),
			self::library(9, '/Trips/Día/h.jpg'),
		];
		$scans = $this->scans();
		$scans->replaceFiles('anna', $rows);
		$scans->replaceFiles('bert', [self::library(2, '/Trips/100%_a/Day/a.jpg')]);
		$scans->saveFiles('anna', [self::read($rows[5]), self::read($rows[6], str_repeat('a', 64)), self::read($rows[7])]);

		foreach ([['/Trips/100%_a'], ['/Trips/100%_a', '/Trips/Día'], ['/Trips/Día'], ['/'], []] as $folders) {
			$below = SearchLevels::below($scans->files('anna'), $folders);
			$need = new ReadNeed($scans->copies('anna'));
			$this->assertEquals($below, $scans->libraryBelow('anna', $folders));
			$this->assertSame(self::ids(array_values(array_filter($below, $need->isOpen(...)))), $scans->openLibraryIds('anna', $folders));
			$this->assertSame(['done' => count(array_filter($below, static fn (FileRow $row): bool => $row->isRead())), 'total' => count($below)], $scans->libraryPlace('anna', $folders));
		}
		$this->assertSame([2, 6], $scans->openLibraryIds('anna', ['/Trips/100%_a']));
		$this->assertSame([1], self::ids($scans->copies('anna')));
		$this->assertSame([2, 7], self::ids($scans->rows('anna', [7, 2, 99])));
		$this->assertSame([3], self::ids($scans->pictureRows('anna', [3, 3])));
	}

	// spec: SELFOLDERS-002.30
	public function testAStartOfMoreFilesThanOneBlockKeepsFillsAndDropsEveryRow(): void {
		$listed = array_map(static fn (int $id): FileRow => self::library($id, "/P/IMG_$id.jpg"), range(1, 1_101));
		$this->scans()->replaceFiles('anna', [...$listed, self::library(9_000, '/P/gone.jpg')]);
		$scanned = self::read($listed[1_099]);
		$this->scans()->saveFiles('anna', [$scanned]);
		$ahead = self::read($listed[1_100]);
		$this->ahead()->save('anna', [$ahead]);

		$this->scans()->replaceFiles('anna', [...$listed, $listed[0]]);

		$this->assertEquals([...array_slice($listed, 0, 1_099), $scanned, $ahead], $this->scans()->files('anna'));
	}

	// spec: SELFOLDERS-002.17
	public function testAListingDropsTheUnlistedFilesWhereverTheirIdsLieOfThatUserOnly(): void {
		$stored = array_map(static fn (int $id): FileRow => self::library($id, "/P/IMG_$id.jpg"), range(1, 1_103));
		$this->scans()->replaceFiles('anna', $stored);
		$this->scans()->replaceFiles('bert', [$stored[0]]);
		$gone = [1, 2, 300, 502, 503, 504, 1_102, 1_103];
		$listed = array_values(array_filter($stored, static fn (FileRow $row): bool => !in_array($row->fileId, $gone, true)));

		$this->scans()->replaceFiles('anna', array_reverse($listed));
		$this->assertEquals($listed, $this->scans()->files('anna'));

		$this->scans()->replaceFiles('anna', []);
		$this->assertSame([], $this->scans()->files('anna'));
		$this->assertEquals([$stored[0]], $this->scans()->files('bert'));
	}

	// spec: SELFOLDERS-002.35
	public function testTheQueriesOfAStartDoNotGrowWithTheLibrary(): void {
		$counter = new QueryCounter(Server::get(IConfig::class));
		$start = fn (string $userId, int $files): int => $counter->count(fn (): mixed => $this->scans()->replaceFiles($userId, array_map(static fn (int $id): FileRow => self::library($id, "/P/IMG_$id.jpg"), range(1, $files))))[1];

		$this->assertSame($start('anna', 2), $start('bert', 200));
		$this->assertCount(200, $this->scans()->files('bert'));
	}

	// spec: SELFOLDERS-002.31
	public function testAScanNotesWhenItLastWorked(): void {
		$scans = $this->scans();
		$scans->startScan('anna', 'scan1', [100 => '/Selektion'], 50);
		$this->assertSame(50, $scans->folders('anna')[0]->workedAt);
		$scans->setPass('anna', 'scan1', 'library:1', null, 70);

		$this->assertEquals([new FolderRow(100, '/Selektion', true, null, 'scan1', 'library:1', 50, null, false, null, 70)], $scans->folders('anna'));
	}

	/**
	 * @param list<FileRow> $rows
	 * @return list<int>
	 */
	private static function ids(array $rows): array {
		return array_map(static fn (FileRow $row): int => $row->fileId, $rows);
	}
}
