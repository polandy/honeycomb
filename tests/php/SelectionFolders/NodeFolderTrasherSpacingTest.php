<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\NodeFolderTrasher;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\Folder\FolderTreeFixture;
use OCA\Honeycomb\Tests\Service\ReadsFolderContents;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\App\IAppManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** An empty selection folder waits for its turn in the trash bin (DELETE-001). */
final class NodeFolderTrasherSpacingTest extends TestCase {
	use FolderTreeFixture;
	use ReadsFolderContents;
	use SpacesTrashNames;

	private function trasher(): NodeFolderTrasher {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		return new NodeFolderTrasher(new UserPhotos($this->resolver()), $apps, $this->trashSpacing(), new NullLogger(), $this->folderContents());
	}

	// spec: DELETE-001.22
	public function testTwoFoldersOfOneNameAreTrashedInDifferentSeconds(): void {
		$this->addFolders('/2019/best', '/2020/best');

		$first = $this->trasher()->trash($this->user(), $this->folderIds['/2019/best']);
		$second = $this->trasher()->trash($this->user(), $this->folderIds['/2020/best']);

		$this->assertSame([TrashResult::Trashed, TrashResult::Trashed], [$first, $second]);
		$this->assertSame(['/2019/best', '/2020/best'], $this->deleted);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	// spec: DELETE-001.25
	public function testAFolderAnswersLockedWhileAnotherRequestDeletesForTheWholeWait(): void {
		$this->addFolders('/2019/best');
		$this->spacingLocks = new FakeLocks([TrashNameSpacing::lockKey('alice')]);

		$this->assertSame(TrashResult::Locked, $this->trasher()->trash($this->user(), $this->folderIds['/2019/best']));
		$this->assertSame([], $this->deleted);
	}
}
