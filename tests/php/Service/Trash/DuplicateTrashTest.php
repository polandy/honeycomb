<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeReleasedFolders;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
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

	private const string SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

	private FakeContentHashStore $hashes;
	private FakeFolderKindStore $kinds;
	private FakeReleasedFolders $released;
	private FakeLocks $cleanupLocks;
	private bool $trashBinOff = false;

	/** @var array<int, Node> */
	private array $nodes = [];

	#[\Override]
	protected function setUp(): void {
		$this->hashes = new FakeContentHashStore();
		$this->kinds = new FakeFolderKindStore();
		$this->released = new FakeReleasedFolders();
		$this->cleanupLocks = new FakeLocks();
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
		return new DuplicateTrash($this->service($nodes, trashBin: !$this->trashBinOff), new UserPhotos(new UserFolderResolver($root)), $this->hashes, $this->originalsGuard(), $this->kinds, new FolderLocks($this->released), new UserJobLock($this->cleanupLocks, new LockWait($this->clock()), new FakeTransactions(), $this->createStub(LoggerInterface::class)));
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
