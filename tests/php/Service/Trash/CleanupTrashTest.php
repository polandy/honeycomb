<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderPictures;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\CleanupTrash;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Tests\Service\FakeCleanupLogStore;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakePairingLists;
use OCA\Honeycomb\Tests\Service\FakeReleasedFolders;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\FakeVersionHistories;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class CleanupTrashTest extends TestCase {
	use TrashServiceFixtures;

	private const string SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
	private const string KEY = 'abcdefgh12345678';
	private const int NOW = 10_000_000;

	private FakeContentHashStore $hashes;
	private FakeCleanupLogStore $log;
	/** @var array<int, Node> */
	private array $nodes = [];

	#[\Override]
	protected function setUp(): void {
		$this->hashes = new FakeContentHashStore();
		$this->log = new FakeCleanupLogStore();
		$backup = $this->folderStub(40, 'Photos/Backup');
		$trip = $this->folderStub(41, 'Photos/2020/Trip');
		// Group A: keeper 1 in the trip, copy 3 with its sidecar 4 in the backup. Group B: keeper 5, copy 6 in the backup.
		$this->nodes = [
			1 => $this->file(1, 'IMG_1.jpg', folder: $trip),
			3 => $this->file(3, 'IMG_1.jpg', size: 300, folder: $backup), 4 => $this->file(4, 'IMG_1.jpg.xmp', 'application/octet-stream', size: 4, folder: $backup),
			5 => $this->file(5, 'IMG_5.jpg', folder: $trip), 6 => $this->file(6, 'IMG_5.jpg', size: 600, folder: $backup),
		];
		foreach ([1, 3, 5, 6] as $lead) {
			$this->hashes->rows[$lead] = new ContentHash($lead, "etag-$lead", 1, self::SHA);
		}
	}

	private function folderStub(int $id, string $path): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($id);
		$folder->method('getPath')->willReturn("/alice/files/$path");
		$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		return $folder;
	}

	private function cleanup(): CleanupTrash {
		$nodes = &$this->nodes;
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$userFolder->method('getRelativePath')->willReturnCallback(static fn (?string $path): ?string => $path !== null && str_starts_with($path, '/alice/files/') ? substr($path, strlen('/alice/files')) : null);
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$photos = new UserPhotos(new UserFolderResolver($root));
		$trash = new DuplicateTrash($this->service($nodes), $photos, $this->hashes, $this->originalsGuard(), new FakeFolderKindStore(), new FolderLocks(new FakeReleasedFolders()), new UserJobLock(new FakeLocks(), new LockWait($this->clock()), new FakeTransactions(), $this->createStub(LoggerInterface::class)), new FakeVersionHistories(), new FolderPictures($photos, new FakeLibraryFiles(), new FakePairingLists()));
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn(self::KEY);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new CleanupTrash($trash, $photos, $this->log, $random, $time);
	}

	/** @return array{tier: string, keeper: list<array{fileId: int, etag: string}>, copies: list<list<array{fileId: int, etag: string}>>} */
	private static function groupA(string $keeperEtag = 'etag-1'): array {
		return ['tier' => 'exact', 'keeper' => [['fileId' => 1, 'etag' => $keeperEtag]], 'copies' => [self::picture(3, 4)]];
	}

	/** @return array{tier: string, keeper: list<array{fileId: int, etag: string}>, copies: list<list<array{fileId: int, etag: string}>>} */
	private static function groupB(): array {
		return ['tier' => 'exact', 'keeper' => self::picture(5), 'copies' => [self::picture(6)]];
	}

	// spec: DUPLICATES-006.17
	public function testTheFirstGroupGetsANewKeyAndTheNextGroupIsLoggedUnderIt(): void {
		$first = $this->cleanup()->trash($this->user(), [self::groupA()], '');
		$second = $this->cleanup()->trash($this->user(), [self::groupB()], $first['run'] ?? '');

		$this->assertSame(self::KEY, $first['run']);
		$this->assertSame(self::KEY, $second['run']);
		$this->assertEquals([
			new CleanupEntry(self::KEY, 3, 3, 40, 'Photos/Backup', 300, self::NOW, CleanupState::Trashed, 1),
			new CleanupEntry(self::KEY, 3, 4, 40, 'Photos/Backup', 4, self::NOW, CleanupState::Trashed, 2),
			new CleanupEntry(self::KEY, 6, 6, 40, 'Photos/Backup', 600, self::NOW, CleanupState::Trashed, 3),
		], $this->log->run('alice', self::KEY));
	}

	// spec: DUPLICATES-006.17
	public function testAChangedKeeperLogsNothingAndMakesNoKey(): void {
		$answer = $this->cleanup()->trash($this->user(), [self::groupA('etag-old')], '');

		$this->assertNull($answer['run']);
		$this->assertSame('keeperChanged', $answer['groups'][0][0][0]['result']->value);
		$this->assertSame([], $this->log->rows);
	}

	// spec: DUPLICATES-006.17
	public function testEntriesOlderThanThirtyDaysAreDroppedWhenTheUserCleansUpAgain(): void {
		$this->log->record('alice', [
			new CleanupEntry('oldoldoldoldoldo', 9, 9, 40, 'Photos/Backup', 1, self::NOW - CleanupTrash::RETENTION_SECONDS - 1),
			new CleanupEntry('newnewnewnewnewn', 8, 8, 40, 'Photos/Backup', 1, self::NOW - CleanupTrash::RETENTION_SECONDS),
		]);

		$this->cleanup()->trash($this->user(), [self::groupB()], '');

		$this->assertSame([], $this->log->run('alice', 'oldoldoldoldoldo'));
		$this->assertCount(1, $this->log->run('alice', 'newnewnewnewnewn'));
	}

	// spec: DUPLICATES-006.17
	public function testAMalformedKeyTouchesNothing(): void {
		try {
			$this->cleanup()->trash($this->user(), [self::groupB()], 'not a key!');
			$this->fail('A malformed key was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(Reason::BadValue, $refused->reason);
		}
		$this->assertSame([], $this->trashed);
	}
}
