<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Trash\CopyRemovalCheck;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Tests\Service\FakeVersionHistories;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\App\IAppManager;
use OCP\Config\IUserConfig;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\StorageNotAvailableException;
use OCP\IAppConfig;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class CopyRemovalCheckTest extends TestCase {
	use TrashServiceFixtures;

	/** @var list<list<int>> */
	private array $searched = [];
	private FakeVersionHistories $histories;
	/** How often the server's trash bin size was read. */
	private int $sizeReads = 0;

	#[\Override]
	protected function setUp(): void {
		$this->histories = new FakeVersionHistories();
	}

	/** @param array<int, File> $nodes */
	private function check(array $nodes, bool $trashBin = true): CopyRemovalCheck {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch(static fn (int $id): ?File => $nodes[$id] ?? null, $this->searched));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(static fn (string $app): bool => $app === 'files_trashbin' && $trashBin);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnArgument(3);
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturnCallback(function (): string {
			$this->sizeReads++;
			return '1000';
		});
		return new CopyRemovalCheck(new UserPhotos(new UserFolderResolver($root)), $apps, new TrashBinGuard($userConfig, $appConfig), $this->histories, $this->createStub(LoggerInterface::class));
	}

	private static function copy(int $lead, int ...$besides): DuplicateCopy {
		$files = array_map(static fn (int $id): array => ['fileId' => $id, 'name' => "$id.jpg", 'size' => 1, 'etag' => "etag-$id", 'role' => $id === $lead ? DuplicateCopy::RENDERED : DuplicateCopy::SIDECAR], [$lead, ...array_values($besides)]);
		return new DuplicateCopy($lead, 'Photos', $files);
	}

	// spec: DUPLICATES-006.27
	public function testACopyThatMayGoHasNoReason(): void {
		$this->assertSame([], $this->check([1 => $this->file(1, 'a.jpg')])->of($this->user(), [self::copy(1)]));
	}

	// spec: DUPLICATES-006.27
	public function testACopyWithAnyFileTheUserMayNotDeleteStays(): void {
		$nodes = [1 => $this->file(1, 'a.jpg'), 2 => $this->file(2, 'b.jpg'), 3 => $this->file(3, 'b.jpg.xmp', 'application/octet-stream', deletable: false)];

		$this->assertSame([2 => KeptReason::NotPermitted], $this->check($nodes)->of($this->user(), [self::copy(1), self::copy(2, 3)]));
	}

	// spec: DUPLICATES-006.27
	public function testACopyWithAFileTheUserDoesNotReachStays(): void {
		$this->assertSame([1 => KeptReason::NotPermitted], $this->check([1 => $this->file(1, 'a.jpg')])->of($this->user(), [self::copy(1, 2)]));
	}

	// spec: DUPLICATES-006.27
	public function testACopyOnAStorageWithoutATrashBinStays(): void {
		$nodes = [1 => $this->file(1, 'a.jpg', trashBin: false), 2 => $this->file(2, 'b.jpg')];

		$this->assertSame([1 => KeptReason::NoTrashBin], $this->check($nodes)->of($this->user(), [self::copy(1), self::copy(2)]));
	}

	// spec: DUPLICATES-006.27
	public function testACopyTheTrashBinHasNoRoomForStays(): void {
		$nodes = [1 => $this->file(1, 'a.jpg', size: 1000), 2 => $this->file(2, 'b.jpg', size: 999)];

		$this->assertSame([1 => KeptReason::TooLarge], $this->check($nodes)->of($this->user(), [self::copy(1), self::copy(2)]));
	}

	// spec: DUPLICATES-006.27
	public function testWithTheTrashBinOffEveryCopyStaysAndNoFileIsLookedUp(): void {
		$nodes = [1 => $this->file(1, 'a.jpg'), 2 => $this->file(2, 'b.jpg')];

		$this->assertSame([1 => KeptReason::NoTrashBin, 2 => KeptReason::NoTrashBin], $this->check($nodes, trashBin: false)->of($this->user(), [self::copy(1), self::copy(2)]));
		$this->assertSame([], $this->searched);
	}

	// spec: DUPLICATES-006.27
	public function testACopyThatCannotBeCheckedStays(): void {
		$broken = $this->file(1, 'a.jpg', onCheck: static fn () => throw new StorageNotAvailableException('gone'));

		$this->assertSame([1 => KeptReason::NoTrashBin], $this->check([1 => $broken])->of($this->user(), [self::copy(1)]));
	}

	// spec: DUPLICATES-002.21, DUPLICATES-002.22
	public function testAVersionStaysAsOneWhateverElseWouldKeepIt(): void {
		$nodes = [1 => $this->file(1, 'a.jpg', deletable: false), 2 => $this->file(2, 'a.jpg.xmp', 'application/octet-stream'), 3 => $this->file(3, 'b.jpg'), 4 => $this->file(4, 'c.jpg')];
		$this->histories->reasons = [2 => KeptReason::Version, 3 => KeptReason::Unreadable];

		$this->assertSame([1 => KeptReason::Version, 3 => KeptReason::Unreadable], $this->check($nodes)->of($this->user(), [self::copy(1, 2), self::copy(3), self::copy(4)]));
		$this->assertSame([], $this->histories->fresh);
	}

	// spec: DUPLICATES-002.22
	public function testAVersionIsNamedBeforeAFileThatCannotBeRead(): void {
		$this->histories->reasons = [1 => KeptReason::Unreadable, 2 => KeptReason::Version];

		$this->assertSame([1 => KeptReason::Version], $this->check([1 => $this->file(1, 'a.jpg'), 2 => $this->file(2, 'a.jpg.xmp')])->of($this->user(), [self::copy(1, 2)]));
	}

	// spec: DUPLICATES-006.27
	public function testTheRoomOfAFolderIsReadOnceForAllItsFiles(): void {
		$nodes = [1 => $this->file(1, 'a.jpg'), 2 => $this->file(2, 'b.jpg'), 3 => $this->file(3, 'c.jpg', size: 1000)];

		$this->assertSame([3 => KeptReason::TooLarge], $this->check($nodes)->of($this->user(), [self::copy(1, 2), self::copy(3)]));
		$this->assertSame(1, $this->sizeReads);
	}

	public function testTheFilesOfAllCopiesAreLookedUpInOneSearch(): void {
		$nodes = [1 => $this->file(1, 'a.jpg'), 2 => $this->file(2, 'a.jpg.xmp', 'application/octet-stream'), 3 => $this->file(3, 'b.jpg')];

		$this->assertSame([], $this->check($nodes)->of($this->user(), [self::copy(1, 2), self::copy(3)]));
		$this->assertSame([[1, 2, 3]], $this->searched);
		$this->assertSame([], $this->check($nodes)->of($this->user(), []));
	}
}
