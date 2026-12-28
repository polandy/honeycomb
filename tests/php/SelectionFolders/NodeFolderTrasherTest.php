<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\NodeFolderTrasher;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Tests\Service\FakeExistingFiles;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\App\IAppManager;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** A folder is empty only when neither the user's listing nor the file cache holds anything in it (SELFOLDERS-006). */
final class NodeFolderTrasherTest extends TestCase {
	use SpacesTrashNames;

	private const int FOLDER = 100;

	private FakeExistingFiles $cache;

	#[\Override]
	protected function setUp(): void {
		$this->cache = new FakeExistingFiles();
	}

	/** @param list<File> $listed what the user's listing of the folder shows */
	private function emptyFor(array $listed): ?bool {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER);
		$folder->method('getDirectoryListing')->willReturn($listed);
		$home = $this->createStub(Folder::class);
		$home->method('getFirstNodeById')->willReturn($folder);
		$home->method('getRelativePath')->willReturn('/Team');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($home);
		$trasher = new NodeFolderTrasher(new UserPhotos(new UserFolderResolver($root)), $this->createStub(IAppManager::class), $this->trashSpacing(), new NullLogger(), $this->cache);
		return $trasher->isEmpty($this->createStub(IUser::class), self::FOLDER);
	}

	// spec: SELFOLDERS-006.7
	public function testOnlyAFolderNeitherTheListingNorTheCacheHoldsAnythingInIsEmpty(): void {
		$this->assertTrue($this->emptyFor([]));
		$this->assertFalse($this->emptyFor([$this->createStub(File::class)]));

		$this->cache->holding = [self::FOLDER];
		$this->assertFalse($this->emptyFor([]));
	}

	// spec: SELFOLDERS-006.8
	public function testAFileCacheThatCannotBeReadNeverSaysEmpty(): void {
		$this->cache->fails = true;

		$this->assertNull($this->emptyFor([]));
	}
}
