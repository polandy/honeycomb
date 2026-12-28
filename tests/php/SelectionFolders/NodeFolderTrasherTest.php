<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\NodeFolderTrasher;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Tests\Service\ReadsFolderContents;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\App\IAppManager;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Storage\IStorage;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** A folder is empty only when neither the user's listing nor the file cache holds anything in it (SELFOLDERS-006). */
final class NodeFolderTrasherTest extends TestCase {
	use ReadsFolderContents;
	use SpacesTrashNames;

	private const int FOLDER = 100;

	/** @param list<File> $listed what the user's listing of the folder shows */
	private function emptyFor(array $listed): ?bool {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER);
		$folder->method('getDirectoryListing')->willReturn($listed);
		$storage = $this->createStub(IStorage::class);
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		$folder->method('getStorage')->willReturn($storage);
		$home = $this->createStub(Folder::class);
		$home->method('getFirstNodeById')->willReturn($folder);
		$home->method('getRelativePath')->willReturn('/Team');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($home);
		$trasher = new NodeFolderTrasher(new UserPhotos(new UserFolderResolver($root)), $this->createStub(IAppManager::class), $this->trashSpacing(), new NullLogger(), $this->folderContents());
		return $trasher->isEmpty($this->createStub(IUser::class), self::FOLDER);
	}

	// spec: SELFOLDERS-006.7
	public function testOnlyAFolderNeitherTheListingNorTheCacheHoldsAnythingInIsEmpty(): void {
		$this->assertTrue($this->emptyFor([]));
		$this->assertFalse($this->emptyFor([$this->createStub(File::class)]));

		$this->folderCache()->holding = [self::FOLDER];
		$this->assertFalse($this->emptyFor([]));
	}

	// spec: SELFOLDERS-006.8
	public function testAFileCacheThatCannotBeReadNeverSaysEmpty(): void {
		$this->folderCache()->fails = true;

		$this->assertNull($this->emptyFor([]));
	}
}
