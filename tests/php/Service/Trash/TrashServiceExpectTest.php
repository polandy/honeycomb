<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\Node;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The trash endpoint's check against the flag rows and its removal of them (ADR 0040). */
final class TrashServiceExpectTest extends TestCase {
	use TrashServiceFixtures;

	/**
	 * A pair numbered from `$first`: the RAW, its sidecar, then the JPEG.
	 * @return array<int, Node>
	 */
	private function pair(int $first, ?\Throwable $rawFailure = null): array {
		$name = sprintf('IMG_%04d', $first);
		return [
			$first => $this->file($first, "$name.CR3", 'image/x-canon-cr3', failure: $rawFailure),
			$first + 1 => $this->file($first + 1, "$name.CR3.xmp", 'application/octet-stream'),
			$first + 2 => $this->file($first + 2, "$name.JPG"),
		];
	}

	/** Gives each file id a row with `$flag`. */
	private function flag(Flag $flag, bool $keepRaw, int ...$fileIds): void {
		foreach ($fileIds as $fileId) {
			$this->flags()->rows[$fileId] = new FileFlag($fileId, $flag, $keepRaw, 100);
		}
	}

	// spec: DELETE-001.15
	public function testTheRowsGoWithTheTrashedFilesAndStayForTheOthers(): void {
		$this->flag(Flag::Rejected, false, 1, 3);
		$this->flag(Flag::Picked, false, 9);

		$results = $this->service($this->pair(1, new LockedException('IMG_0001.CR3')))->trash($this->user(), [self::picture(3, 1, 2)], 'rejected');

		$this->assertSame([[['fileId' => 3, 'result' => 'trashed'], ['fileId' => 1, 'result' => 'locked'], ['fileId' => 2, 'result' => 'skipped']]], self::results($results));
		$this->assertSame([1, 9], array_keys($this->flags()->rows));
	}

	// spec: DELETE-001.15
	public function testTheRowsGoWithoutAnExpectationToo(): void {
		$this->flag(Flag::Picked, false, 1, 3);

		$this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2, 3)]);

		$this->assertSame([], $this->flags()->rows);
	}

	// spec: DELETE-001.15
	public function testAFailedRemovalOfTheRowsIsLoggedAndTheAnswerStands(): void {
		$this->flag(Flag::Rejected, false, 1, 3);
		$this->flags()->removeFails = true;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->stringContains('flag'), $this->arrayHasKey('exception'));

		$results = $this->service($this->pair(1), logger: $logger)->trash($this->user(), [self::picture(1, 2, 3)], 'rejected');

		$this->assertSame(['trashed', 'trashed', 'trashed'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([1, 3, 2], $this->trashed);
	}

	// spec: DELETE-001.16
	public function testAPictureWhoseDecisionChangedKeepsItsFilesAndRows(): void {
		$this->flag(Flag::Rejected, false, 1, 3, 4);
		$this->flag(Flag::Picked, false, 6);

		$results = $this->service($this->pair(1) + $this->pair(4))->trash($this->user(), [self::picture(1, 2, 3), self::picture(4, 5, 6)], 'rejected');

		$this->assertSame([
			[['fileId' => 1, 'result' => 'trashed'], ['fileId' => 2, 'result' => 'trashed'], ['fileId' => 3, 'result' => 'trashed']],
			[['fileId' => 4, 'result' => 'decisionChanged'], ['fileId' => 5, 'result' => 'decisionChanged'], ['fileId' => 6, 'result' => 'decisionChanged']],
		], self::results($results));
		$this->assertSame([1, 3, 2], $this->trashed);
		$this->assertSame([4, 6], array_keys($this->flags()->rows));
	}

	// spec: DELETE-001.16
	public function testAMemberWithoutARowIsNotRejected(): void {
		$this->flag(Flag::Rejected, false, 1);

		$results = $this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2, 3)], 'rejected');

		$this->assertSame(['decisionChanged', 'decisionChanged', 'decisionChanged'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-001.16
	public function testAFailedCheckOfAFileComesBeforeTheRows(): void {
		$this->flag(Flag::Picked, false, 1, 3);

		$results = $this->service($this->pair(1))->trash($this->user(), [[['fileId' => 1, 'etag' => 'stale'], ...self::picture(2, 3)]], 'rejected');

		$this->assertSame(['changed', 'skipped', 'skipped'], array_column(self::results($results)[0], 'result'));
	}

	// spec: DELETE-001.17
	public function testARawGoesOnlyWhileItIsNeitherKeptNorRejected(): void {
		$this->flag(Flag::Picked, false, 1);
		$this->flag(Flag::Unflagged, true, 4);
		$this->flag(Flag::Rejected, false, 7);
		$nodes = $this->pair(1) + $this->pair(4) + $this->pair(7) + $this->pair(10);

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2), self::picture(4, 5), self::picture(7, 8), self::picture(10, 11)], 'rawRemovable', [0 => [3], 1 => [6], 2 => [9], 3 => [12]]);

		$this->assertSame(
			[['trashed', 'trashed'], ['decisionChanged', 'decisionChanged'], ['decisionChanged', 'decisionChanged'], ['trashed', 'trashed']],
			array_map(static fn (array $picture): array => array_column($picture, 'result'), self::results($results)),
		);
		$this->assertSame([1, 2, 10, 11], $this->trashed);
	}

	// spec: DELETE-006.12
	public function testKeepRawSetAfterTheRequestWasReadStillKeepsTheRaw(): void {
		$this->flag(Flag::Picked, false, 1, 3, 4, 6);
		$this->flags()->afterFind = function (int $reads): void {
			if ($reads === 1) {
				$this->flag(Flag::Picked, true, 4, 6);
			}
		};
		$nodes = $this->pair(1) + $this->pair(4);

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2), self::picture(4, 5)], 'rawRemovable', [0 => [3], 1 => [6]]);

		$this->assertSame([['trashed', 'trashed'], ['decisionChanged', 'decisionChanged']], array_map(static fn (array $picture): array => array_column($picture, 'result'), self::results($results)));
		$this->assertSame([1, 2], $this->trashed);
	}

	// spec: DELETE-006.12
	public function testAJpegMarkedKeepRawKeepsTheRawOfItsPair(): void {
		$this->flag(Flag::Picked, false, 1, 4);
		$this->flag(Flag::Picked, true, 6);
		$nodes = $this->pair(1) + $this->pair(4);

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2), self::picture(4, 5)], 'rawRemovable', [0 => [3], 1 => [6]]);

		$this->assertSame([['trashed', 'trashed'], ['decisionChanged', 'decisionChanged']], array_map(static fn (array $picture): array => array_column($picture, 'result'), self::results($results)));
		$this->assertSame([1, 2], $this->trashed);
		$this->assertArrayHasKey(4, $this->flags()->rows);
	}

	/** @return array<string, array{?Flag, bool}> */
	public static function rowsOfAPartner(): array {
		return [
			'no row' => [null, false],
			'unflagged' => [Flag::Unflagged, false],
			'picked' => [Flag::Picked, false],
			'rejected' => [Flag::Rejected, false],
			'picked and Keep RAW' => [Flag::Picked, true],
		];
	}

	// spec: DELETE-006.15
	#[DataProvider('rowsOfAPartner')]
	public function testAPartnerTheUserDoesNotReachKeepsTheRawWhateverItsRowSays(?Flag $flag, bool $keepRaw): void {
		if ($flag !== null) {
			$this->flag($flag, $keepRaw, 157);
		}

		$results = $this->service($this->pair(1) + $this->pair(4))->trash($this->user(), [self::picture(1, 2), self::picture(4, 5)], 'rawRemovable', [0 => [3, 157], 1 => [6]]);

		$this->assertSame([['decisionChanged', 'decisionChanged'], ['trashed', 'trashed']], array_map(static fn (array $picture): array => array_column($picture, 'result'), self::results($results)));
		$this->assertSame([4, 5], $this->trashed);
	}

	// spec: DELETE-006.15
	#[DataProvider('rowsOfAPartner')]
	public function testAJpegThatIsGoneKeepsTheRawOfItsPair(?Flag $flag, bool $keepRaw): void {
		$nodes = $this->pair(1);
		unset($nodes[3]);
		if ($flag !== null) {
			$this->flag($flag, $keepRaw, 3);
		}

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2)], 'rawRemovable', [0 => [3]]);

		$this->assertSame(['decisionChanged', 'decisionChanged'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-006.15
	public function testARejectedRunAnswersAnUnreachedPartnerTheSameWhateverItsRowSays(): void {
		$this->flag(Flag::Rejected, false, 1, 3, 4, 6, 157);
		$nodes = $this->pair(1) + $this->pair(4);

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 3), self::picture(4, 6)], 'rejected', [0 => [157], 1 => [158]]);

		$this->assertSame(array_fill(0, 2, ['decisionChanged', 'decisionChanged']), array_map(static fn (array $picture): array => array_column($picture, 'result'), self::results($results)));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-001.16
	public function testRowsThatCannotBeReadTouchNothing(): void {
		$this->flag(Flag::Rejected, false, 1, 2, 3);
		$this->flags()->readFails = true;

		try {
			$this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2, 3)], 'rejected');
			$this->fail('The failed read must reach the caller');
		} catch (\OCP\DB\Exception) {
			$this->assertSame([], $this->trashed);
		}
	}

	/** @return array<string, array{mixed}> */
	public static function malformedExpectations(): array {
		return [
			'unknown' => ['picked'],
			'empty' => [''],
			'not a string' => [['rejected']],
		];
	}

	// spec: DELETE-001.18
	#[DataProvider('malformedExpectations')]
	public function testAMalformedExpectationTouchesNothing(mixed $expect): void {
		$this->flag(Flag::Rejected, false, 1, 3);
		$this->expectException(InvalidRequestException::class);

		try {
			$this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2, 3)], $expect);
		} finally {
			$this->assertSame([], $this->trashed);
		}
	}

	/** A folder with this file id at this path. */
	private function folderNumbered(int $id, string $path = '/alice/files/Trip'): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($id);
		$folder->method('getPath')->willReturn($path);
		$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		return $folder;
	}

	/** @return array<string, array{string}> */
	public static function lostPartners(): array {
		return ['gone' => ['gone'], 'in another folder' => ['moved'], 'no photo' => ['sidecar'], 'none named' => ['none']];
	}

	// spec: DELETE-006.14
	#[DataProvider('lostPartners')]
	public function testARawWhoseJpegIsNoLongerBesideItStays(string $jpeg): void {
		$folder = $this->folderNumbered(7);
		$nodes = [1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3', folder: $folder), 2 => $this->file(2, 'IMG_0001.CR3.xmp', 'application/octet-stream', folder: $folder)];
		if ($jpeg === 'moved') {
			$nodes[3] = $this->file(3, 'IMG_0001.JPG', folder: $this->folderNumbered(8));
		} elseif ($jpeg === 'sidecar') {
			$nodes[3] = $this->file(3, 'IMG_0001.JPG.xmp', 'application/octet-stream', folder: $folder);
		}

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2)], 'rawRemovable', [0 => $jpeg === 'none' ? [] : [3]]);

		$this->assertSame(['decisionChanged', 'decisionChanged'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-006.14
	public function testARawIsNotDeletedForGoodWhenARescanFindsItsJpegGone(): void {
		$nodes = [1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3', trashBin: false), 3 => $this->file(3, 'IMG_0001.JPG', trashBin: false, freshEtag: '')];

		$results = $this->service($nodes)->trash($this->user(), [[['fileId' => 1, 'etag' => 'etag-1', 'permanent' => true]]], 'rawRemovable', [0 => [3]]);

		$this->assertSame([[['fileId' => 1, 'result' => 'decisionChanged']]], self::results($results));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-006.14
	public function testARawWhoseJpegCannotBeReadStaysAsFailedAndIsLogged(): void {
		$jpeg = $this->createStub(File::class);
		$jpeg->method('getMimetype')->willThrowException(new GenericFileException('offline'));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('The file a RAW leaves behind could not be checked', $this->callback(
			static fn (array $context): bool => $context['fileId'] === 1 && $context['exception'] instanceof GenericFileException,
		));

		$results = $this->service([1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3'), 3 => $jpeg], logger: $logger)->trash($this->user(), [self::picture(1)], 'rawRemovable', [0 => [3]]);

		$this->assertSame([[['fileId' => 1, 'result' => 'failed']]], self::results($results));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-001.27
	public function testARawOfARequestThatNamesNoJpegStays(): void {
		$results = $this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2)], 'rawRemovable');

		$this->assertSame(['decisionChanged', 'decisionChanged'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-001.27
	public function testARawThatNamesItselfAsItsJpegStays(): void {
		$results = $this->service($this->pair(1))->trash($this->user(), [self::picture(1, 2)], 'rawRemovable', [0 => [1]]);

		$this->assertSame(['decisionChanged', 'decisionChanged'], array_column(self::results($results)[0], 'result'));
		$this->assertSame([], $this->trashed);
	}

	/** @return array<string, array{?array{string, string}, string, string}> the subfolder names, the JPEG's folder and the result */
	public static function subfolderPartners(): array {
		return [
			'in the sibling subfolder' => [['RAW', 'JPEG'], '/alice/files/Trip/JPEG', 'trashed'],
			'in the parent of the subfolder' => [['RAW', 'JPEG'], '/alice/files/Trip', 'trashed'],
			'in the subfolder of another folder' => [['RAW', 'JPEG'], '/alice/files/Other/JPEG', 'decisionChanged'],
			'in a folder the mode does not name' => [['RAW', 'JPEG'], '/alice/files/Trip/Sorted', 'decisionChanged'],
			'subfolder name in another case beyond ASCII' => [['RAW', 'übrige'], '/alice/files/Trip/ÜBRIGE', 'trashed'],
			'sibling folder without the mode' => [null, '/alice/files/Trip/JPEG', 'decisionChanged'],
		];
	}

	/**
	 * @param ?array{string, string} $subfolders
	 */
	// spec: DELETE-001.28
	#[DataProvider('subfolderPartners')]
	public function testInSeparateSubfoldersTheJpegLiesInThePairingFolder(?array $subfolders, string $jpegFolder, string $result): void {
		$nodes = [
			1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3', folder: $this->folderNumbered(7, '/alice/files/Trip/RAW')),
			3 => $this->file(3, 'IMG_0001.JPG', folder: $this->folderNumbered(8, $jpegFolder)),
		];
		$rules = $subfolders === null ? null : PairingRules::fromRequest(null, null, ...$subfolders);

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1)], 'rawRemovable', [0 => [3]], rules: $rules);

		$this->assertSame([[['fileId' => 1, 'result' => $result]]], self::results($results));
	}
}
