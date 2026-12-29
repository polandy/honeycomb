<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderPictures;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakePairingLists;
use OCA\Honeycomb\Tests\Service\FakeReleasedFolders;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\FakeVersionHistories;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class DuplicateTrashTest extends TestCase {
	use TrashServiceFixtures;

	/** The file of a folder that is a share of another user, which the duplicates listing leaves out. */
	private const int RECEIVED = 10;
	/** The types Nextcloud gives the files that are no images to it. */
	private const array MIME_TYPES = ['xmp' => 'application/octet-stream', 'x3f' => 'application/octet-stream', 'mov' => 'video/quicktime'];

	private const string SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

	private FakeContentHashStore $hashes;
	private FakeFolderKindStore $kinds;
	private FakeReleasedFolders $released;
	private FakeLocks $cleanupLocks;
	private FakeVersionHistories $histories;
	private bool $trashBinOff = false;
	private FakeLibraryFiles $library;

	/** @var array<int, Node> */
	private array $nodes = [];

	#[\Override]
	protected function setUp(): void {
		$this->hashes = new FakeContentHashStore();
		$this->kinds = new FakeFolderKindStore();
		$this->released = new FakeReleasedFolders();
		$this->cleanupLocks = new FakeLocks();
		$this->histories = new FakeVersionHistories();
		$this->library = new FakeLibraryFiles();
		// Group A: keeper 1 (a RAW 2 with it), copy 3 with its sidecar 4. Group B: keeper 5, copy 6.
		$this->nodes = [
			1 => $this->file(1, 'IMG_1.jpg'), 2 => $this->file(2, 'IMG_1.cr3', 'image/x-canon-cr3'),
			3 => $this->file(3, 'IMG_1 copy.jpg'), 4 => $this->file(4, 'IMG_1 copy.jpg.xmp', 'application/octet-stream'),
			5 => $this->file(5, 'IMG_5.jpg'), 6 => $this->file(6, 'IMG_5 copy.jpg'),
		];
		foreach ([1, 3, 5, 6] as $lead) {
			$this->hashes->rows[$lead] = new ContentHash($lead, "etag-$lead", 1, self::SHA);
		}
	}

	private function trash(): DuplicateTrash {
		$nodes = $this->nodes;
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$userFolder->method('getRelativePath')->willReturnCallback(static fn (?string $path): ?string => $path !== null && str_starts_with($path, '/alice/files/') ? substr($path, strlen('/alice/files')) : null);
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$photos = new UserPhotos(new UserFolderResolver($root));
		return new DuplicateTrash($this->service($nodes, trashBin: !$this->trashBinOff), $photos, $this->hashes, $this->originalsGuard(), $this->kinds, new FolderLocks($this->released), new UserJobLock($this->cleanupLocks, new LockWait($this->clock()), new FakeTransactions(), $this->createStub(LoggerInterface::class)), $this->histories, new FolderPictures($photos, $this->library, new FakePairingLists(PairingExtensions::fromRequest(['cr2', 'x9r', 'x3f'], ['jpg', 'jpeg', 'mov']))));
	}

	/** @return array{tier: string, keeper: list<array{fileId: int, etag: string}>, copies: list<list<array{fileId: int, etag: string}>>} */
	private static function groupA(string $tier = 'exact', string $keeperEtag = 'etag-1'): array {
		return ['tier' => $tier, 'keeper' => [['fileId' => 1, 'etag' => $keeperEtag], ...self::picture(2)], 'copies' => [self::picture(3, 4)]];
	}

	/** @return array{tier: string, keeper: list<array{fileId: int, etag: string}>, copies: list<list<array{fileId: int, etag: string}>>} */
	private static function groupB(): array {
		return ['tier' => 'exact', 'keeper' => self::picture(5), 'copies' => [self::picture(6)]];
	}

	// spec: DUPLICATES-006.6
	public function testAnUnchangedKeeperLetsItsCopiesGoAndIsNeverTouched(): void {
		$answer = $this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([3, 4, 6], $this->trashed);
		$this->assertSame([
			[[['fileId' => 3, 'result' => 'trashed'], ['fileId' => 4, 'result' => 'trashed']]],
			[[['fileId' => 6, 'result' => 'trashed']]],
		], self::groupResults($answer));
	}

	// spec: DUPLICATES-006.7
	public function testAChangedKeeperSkipsItsGroupWholeAndTheOtherGroupGoes(): void {
		$answer = $this->trash()->trash($this->user(), [self::groupA(keeperEtag: 'etag-old'), self::groupB()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([
			[[['fileId' => 3, 'result' => 'keeperChanged'], ['fileId' => 4, 'result' => 'keeperChanged']]],
			[[['fileId' => 6, 'result' => 'trashed']]],
		], self::groupResults($answer));
	}

	// spec: DUPLICATES-006.7
	public function testAVanishedKeeperFileSkipsItsGroup(): void {
		unset($this->nodes[2]);

		$answer = $this->trash()->trash($this->user(), [self::groupA()]);

		$this->assertSame([], $this->trashed);
		$this->assertSame([[[['fileId' => 3, 'result' => 'keeperChanged'], ['fileId' => 4, 'result' => 'keeperChanged']]]], self::groupResults($answer));
	}

	/** @return array<string, array{\Closure(FakeContentHashStore): void}> */
	public static function changedHashes(): array {
		$other = str_repeat('b', 64);
		return [
			'the keeper hash differs' => [static fn (FakeContentHashStore $store) => $store->rows[1] = new ContentHash(1, 'etag-1', 1, $other)],
			'the keeper hash is of another etag' => [static fn (FakeContentHashStore $store) => $store->rows[1] = new ContentHash(1, 'etag-old', 1, self::SHA)],
			'the keeper has no hash' => [static function (FakeContentHashStore $store): void {
				unset($store->rows[1]);
			}],
			'the copy has no hash' => [static function (FakeContentHashStore $store): void {
				unset($store->rows[3]);
			}],
		];
	}

	// spec: DUPLICATES-006.7
	/** @param \Closure(FakeContentHashStore): void $change */
	#[DataProvider('changedHashes')]
	public function testAnExactGroupNeedsTheSameStoredHashOfKeeperAndCopy(\Closure $change): void {
		$change($this->hashes);

		$answer = $this->trash()->trash($this->user(), [self::groupA()]);

		$this->assertSame([], $this->trashed);
		$this->assertSame('keeperChanged', self::groupResults($answer)[0][0][0]['result']);
	}

	/** Group A whose copy holds the RAW 7 too. */
	private function groupWithRaw(): array {
		$this->nodes[7] = $this->file(7, 'IMG_1 copy.nef', 'image/x-nikon-nef');
		return array_replace(self::groupA(), ['copies' => [self::picture(3, 7, 4)]]);
	}

	/** @return array<string, array{?ContentHash, ?ContentHash, bool}> the hash of the keeper's RAW, of the copy's RAW, and whether the copy goes */
	public static function rawHashes(): array {
		$raw = str_repeat('c', 64);
		return [
			'equal RAWs' => [new ContentHash(2, 'etag-2', 1, $raw), new ContentHash(7, 'etag-7', 1, $raw), true],
			'other RAWs' => [new ContentHash(2, 'etag-2', 1, $raw), new ContentHash(7, 'etag-7', 1, str_repeat('d', 64)), false],
			'the copy RAW never hashed' => [new ContentHash(2, 'etag-2', 1, $raw), null, false],
			'the keeper RAW never hashed' => [null, new ContentHash(7, 'etag-7', 1, $raw), false],
			'the keeper RAW hash of another etag' => [new ContentHash(2, 'etag-old', 1, $raw), new ContentHash(7, 'etag-7', 1, $raw), false],
		];
	}

	// spec: DUPLICATES-006.25
	#[DataProvider('rawHashes')]
	public function testAnExactGroupNeedsEveryRemovedRawAmongTheKeeperFiles(?ContentHash $keeper, ?ContentHash $copy, bool $goes): void {
		$group = $this->groupWithRaw();
		foreach (array_filter([$keeper, $copy]) as $hash) {
			$this->hashes->rows[$hash->fileId] = $hash;
		}

		$answer = $this->trash()->trash($this->user(), [$group]);

		$this->assertSame($goes ? [3, 7, 4] : [], $this->trashed);
		$this->assertSame(array_fill(0, 3, $goes ? 'trashed' : 'keeperChanged'), array_column(self::groupResults($answer)[0][0], 'result'));
	}

	// spec: DUPLICATES-006.7
	public function testASameImageGroupChecksTheKeeperEtagOnly(): void {
		$this->hashes->rows = [];

		$this->trash()->trash($this->user(), [self::groupA('same')]);

		$this->assertSame([3, 4], $this->trashed);
	}

	/** @return array<string, array{mixed, Reason}> */
	public static function malformed(): array {
		$group = self::groupA();
		return [
			'groups no list' => [['a' => $group], Reason::NotAList],
			'a group no object' => [[7], Reason::BadValue],
			'an unknown tier' => [[array_replace($group, ['tier' => 'near'])], Reason::BadValue],
			'no keeper' => [[array_replace($group, ['keeper' => []])], Reason::BadValue],
			'no copy' => [[array_replace($group, ['copies' => []])], Reason::BadValue],
			'an empty copy' => [[array_replace($group, ['copies' => [[]]])], Reason::BadValue],
			'a bad file' => [[array_replace($group, ['copies' => [[['fileId' => 0, 'etag' => 'e']]]])], Reason::BadValue],
			'the keeper among the copies' => [[array_replace($group, ['copies' => [self::picture(3, 4), self::picture(1)]])], Reason::Duplicate],
			'a file in two groups' => [[$group, array_replace(self::groupB(), ['copies' => [self::picture(3)]])], Reason::Duplicate],
		];
	}

	/** @return list<list<list<array{fileId: int, result: string}>>> */
	private static function groupResults(array $groups): array {
		/** @var list<list<list<array{fileId: int, result: string}>>> */
		return json_decode(json_encode($groups, JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);
	}

	// spec: DUPLICATES-006.8
	#[DataProvider('malformed')]
	public function testAMalformedRequestTouchesNothing(mixed $groups, Reason $reason): void {
		try {
			$this->trash()->trash($this->user(), is_array($groups) ? $groups : []);
			$this->fail('The request was accepted');
		} catch (InvalidRequestException $refused) {
			$this->assertSame($reason, $refused->reason);
			$this->assertSame([], $this->trashed);
		}
	}

	// spec: DUPLICATES-006.8
	public function testMoreFilesThanTheLimitTouchNothing(): void {
		$copies = array_map(static fn (int $id): array => self::picture($id), range(10, 509));

		$this->expectExceptionObject(InvalidRequestException::because(Reason::TooMany, 'At most 500 files'));

		$this->trash()->trash($this->user(), [['tier' => 'exact', 'keeper' => self::picture(1), 'copies' => $copies]]);
	}

	// spec: DUPLICATES-006.9
	public function testProtectedOriginalsRefuseTheRequestAndTouchNothing(): void {
		$this->protectOriginals = 'yes';

		try {
			$this->trash()->trash($this->user(), [self::groupA()]);
			$this->fail('The trash went through');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->trashed);
		}
	}

	/** @return array<string, array{int, KeptReason}> */
	public static function versions(): array {
		return ['the photo is a version' => [3, KeptReason::Version], 'its sidecar says so' => [4, KeptReason::Version], 'the history cannot be read' => [3, KeptReason::Unreadable]];
	}

	// spec: DUPLICATES-006.28
	#[DataProvider('versions')]
	public function testAVersionStaysWholeAndTheOtherCopiesGo(int $fileId, KeptReason $reason): void {
		$this->nodes[7] = $this->file(7, 'IMG_1 copy 2.jpg');
		$this->hashes->rows[7] = new ContentHash(7, 'etag-7', 1, self::SHA);
		$this->histories->reasons = [$fileId => $reason];
		$group = array_replace(self::groupA(), ['copies' => [self::picture(3, 4), self::picture(7)]]);

		$answer = $this->trash()->trash($this->user(), [$group, self::groupB()]);

		$this->assertSame([7, 6], $this->trashed);
		$this->assertSame([
			[[['fileId' => 3, 'result' => 'version'], ['fileId' => 4, 'result' => 'version']], [['fileId' => 7, 'result' => 'trashed']]],
			[[['fileId' => 6, 'result' => 'trashed']]],
		], self::groupResults($answer));
		$this->assertSame([], $this->histories->listed);
	}

	/**
	 * Puts files into one folder, by file id; the versions among them are given apart.
	 * @param array<int, string> $names
	 * @param list<int> $versions
	 */
	private function inOneFolder(array $names, array $versions): void {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(90);
		$folder->method('getPath')->willReturn('/alice/files/Photos');
		$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		$files = [];
		foreach ($names as $fileId => $name) {
			$type = self::MIME_TYPES[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? 'image/jpeg';
			$files[$fileId] = $this->file($fileId, $name, $type, folder: $folder);
			$row = ['fileId' => $fileId, 'parent' => 90, 'name' => $name, 'size' => 1, 'etag' => "etag-$fileId"];
			if (str_ends_with(strtolower($name), '.xmp')) {
				$this->library->sidecars[] = $row;
			} elseif (str_starts_with($type, 'image/') && $fileId !== self::RECEIVED) {
				$this->library->hashable[] = $row;
			}
		}
		$this->nodes = array_replace($this->nodes, $files);
		$folder->method('getDirectoryListing')->willReturn(array_values($files));
		$this->histories->reasons = array_fill_keys($versions, KeptReason::Version);
	}

	/** @return array<string, array{array<int, string>, string}> the files of the folder, 8 being the version, and the result */
	public static function unsentFiles(): array {
		return [
			'the sidecar of the kept copy' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1.jpg.xmp'], 'keeperChanged'],
			'the sidecar of the kept copy, shared with its RAW' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1.xmp'], 'keeperChanged'],
			'the sidecar of the kept copy, in capitals' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1.jpg.XMP'], 'keeperChanged'],
			'the sidecar of the kept copy, in other letters' => [[1 => 'IMG_1.jpg', 8 => 'img_1.JPG.Xmp'], 'keeperChanged'],
			'a darktable duplicate of the kept copy' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1_01.jpg.xmp'], 'keeperChanged'],
			'the JPEG of the kept RAW' => [[1 => 'IMG_1.cr2', 8 => 'IMG_1.jpg'], 'keeperChanged'],
			'the sidecar of the copy to remove' => [[3 => 'IMG_1 copy.jpg', 8 => 'IMG_1 copy.xmp'], 'version'],
			'a darktable duplicate of the copy to remove' => [[3 => 'IMG_1 copy.jpg', 8 => 'IMG_1 copy_02.jpg.xmp'], 'version'],
			'the JPEG of the RAW to remove' => [[3 => 'IMG_1 copy.cr2', 8 => 'IMG_1 copy.jpg'], 'version'],
			'the JPEG of the sidecar to remove' => [[3 => 'IMG_1 copy.jpg.xmp', 8 => 'IMG_1 copy.jpg'], 'version'],
			'the JPEG of the RAW to remove, beside a video' => [[3 => 'IMG_1 copy.cr2', 8 => 'IMG_1 copy.jpg', 9 => 'IMG_1 copy.mov'], 'version'],
			'the JPEG of the RAW to remove, beside a RAW the listing leaves out' => [[3 => 'IMG_1 copy.cr2', 8 => 'IMG_1 copy.jpg', 9 => 'IMG_1 copy.x3f'], 'version'],
			'the sidecar of the kept copy, beside a video' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1.xmp', 9 => 'IMG_1.mov'], 'keeperChanged'],
			'the JPEG of the RAW to remove, beside a received share' => [[3 => 'IMG_1 copy.cr2', 8 => 'IMG_1 copy.jpg', self::RECEIVED => 'IMG_1 copy.jpeg'], 'version'],
			'the sidecar of the kept copy, beside a received share' => [[1 => 'IMG_1.jpg', 8 => 'IMG_1.xmp', self::RECEIVED => 'IMG_1.jpeg'], 'keeperChanged'],
			'the JPEG of a RAW only the user pairs' => [[3 => 'IMG_1 copy.x9r', 8 => 'IMG_1 copy.jpg'], 'version'],
		];
	}

	// spec: DUPLICATES-006.28
	/** @param array<int, string> $names */
	#[DataProvider('unsentFiles')]
	public function testAFileOfThePictureTheRequestLeavesOutIsReadToo(array $names, string $result): void {
		$this->inOneFolder($names, [8]);

		$answer = $this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([['fileId' => 3, 'result' => $result], ['fileId' => 4, 'result' => $result]], self::groupResults($answer)[0][0]);
	}

	// spec: DUPLICATES-006.28
	public function testAnotherPictureCountsForNoneAndTheFoldersAreReadOnce(): void {
		$this->inOneFolder([1 => 'IMG_1.jpg', 3 => 'IMG_1 copy.jpg', 5 => 'IMG_5.jpg', 6 => 'IMG_5 copy.jpg', 8 => 'IMG_11.jpg', 9 => 'IMG_11.xmp'], [8, 9]);

		$this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([3, 4, 6], $this->trashed);
		$this->assertCount(2, $this->library->hashCalls);
	}

	/** @return array<string, array{KeptReason}> */
	public static function keptReasonsOfAKeeper(): array {
		return ['a version' => [KeptReason::Version], 'its history cannot be read' => [KeptReason::Unreadable]];
	}

	// spec: DUPLICATES-006.28
	#[DataProvider('keptReasonsOfAKeeper')]
	public function testNoCopyGoesWhileTheKeptOneIsAVersion(KeptReason $reason): void {
		$this->histories->reasons = [1 => $reason];

		$answer = $this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([['fileId' => 3, 'result' => 'keeperChanged'], ['fileId' => 4, 'result' => 'keeperChanged']], self::groupResults($answer)[0][0]);
	}

	/** @return array<string, array{array{deletable?: bool, trashBin?: bool, size?: int}, string}> how the sidecar 4 of copy 3 is refused, and the result it gets */
	public static function refusals(): array {
		return [
			'no permission to delete' => [['deletable' => false], 'notPermitted'],
			'a storage without a trash bin' => [['trashBin' => false], 'noTrashBin'],
			'too large for the trash bin' => [['size' => 1000], 'tooLarge'],
		];
	}

	// spec: DUPLICATES-006.28
	/** @param array{deletable?: bool, trashBin?: bool, size?: int} $refusal */
	#[DataProvider('refusals')]
	public function testACopyOfWhichOneFileMayNotGoStaysWholeAndTheOtherGroupGoes(array $refusal, string $result): void {
		$this->nodes[4] = $this->file(4, 'IMG_1 copy.jpg.xmp', 'application/octet-stream', ...$refusal);

		$answer = $this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([['fileId' => 3, 'result' => 'skipped'], ['fileId' => 4, 'result' => $result]], self::groupResults($answer)[0][0]);
	}

	/** Puts copy 6 of group B into the folder `$id` at `$path`. */
	private function copyIn(int $id, string $path): void {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($id);
		$folder->method('getPath')->willReturn("/alice/files/$path");
		$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		$this->nodes[6] = $this->file(6, 'IMG_5 copy.jpg', folder: $folder);
	}

	/** @return array<string, array{string, ?FolderKind}> */
	public static function lockedFolders(): array {
		return [
			'a slideshow folder by name' => ['Photos/Diashow Rom 2015', null],
			'a selection folder by name' => ['Photos/Auswahl 2011', null],
			'a folder the user marked selection' => ['Photos/Misc', FolderKind::Selection],
		];
	}

	// spec: DUPLICATES-006.12
	#[DataProvider('lockedFolders')]
	public function testALockedCopyInTheBodyRefusesTheWholeRequestAndTouchesNothing(string $path, ?FolderKind $override): void {
		$this->copyIn(60, $path);
		if ($override !== null) {
			$this->kinds->rows['alice'][60] = $override;
		}

		try {
			$this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);
			$this->fail('The locked copy was accepted');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(Reason::Locked, $refused->reason);
			$this->assertSame([], $this->trashed);
		}
	}

	// spec: DUPLICATES-006.12
	public function testAnOverrideToAnotherKindUnlocksASelectionName(): void {
		$this->copyIn(60, 'Photos/Auswahl 2011');
		$this->kinds->rows['alice'][60] = FolderKind::Backup;

		$this->trash()->trash($this->user(), [self::groupB()]);

		$this->assertSame([6], $this->trashed);
	}

	// spec: DUPLICATES-006.14
	public function testAResolvedSelectionFolderLetsItsCopyGo(): void {
		$this->copyIn(60, 'Photos/Diashow Rom 2015');
		$this->released->ids['alice'] = [60];

		$this->trash()->trash($this->user(), [self::groupA(), self::groupB()]);

		$this->assertSame([3, 4, 6], $this->trashed);
	}

	// spec: DUPLICATES-006.22
	public function testACleanupThatKeepsTheOtherCopyMeanwhileMovesNothing(): void {
		$other = null;
		$this->nodes[6] = $this->file(6, 'IMG_5 copy.jpg', onCheck: function () use (&$other): void {
			$other = $this->trash()->trash($this->user(), [['tier' => 'exact', 'keeper' => self::picture(6), 'copies' => [self::picture(5)]]]);
		});

		$answer = $this->trash()->trash($this->user(), [self::groupB()]);

		$this->assertSame([6], $this->trashed);
		$this->assertSame([[[['fileId' => 6, 'result' => 'trashed']]]], self::groupResults($answer));
		$this->assertNotNull($other);
		$this->assertSame([[[['fileId' => 5, 'result' => 'locked']]]], self::groupResults($other));
	}

	// spec: DUPLICATES-006.22
	public function testTheLockIsFreeAgainAfterACleanupAndAfterAFailedOne(): void {
		$this->trash()->trash($this->user(), [self::groupB()]);
		$this->assertSame([], $this->cleanupLocks->held);

		$this->trashBinOff = true;
		try {
			$this->trash()->trash($this->user(), [self::groupA()]);
			$this->fail('The disabled trash bin did not refuse');
		} catch (TrashBinDisabledException) {
			$this->assertSame([], $this->cleanupLocks->held);
		}
	}
}
