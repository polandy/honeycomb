<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\IMimeTypeDetector;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;

/** Files a replacing move left under its temporary name, found and renamed back (MOVE-002.19, .20). */
final class StrandedMovesTest extends TestCase {
	use FakeTree;
	use RecordsAudit;

	private function stranded(): StrandedMoves {
		$mimeTypes = $this->createStub(IMimeTypeDetector::class);
		$mimeTypes->method('getAllMappings')->willReturn(['_comment' => ['x', null], 'raf' => ['image/x-fuji-raf', null], 'jpg' => ['image/jpeg', null], 'jpeg' => ['image/jpeg', null], 7 => ['application/x-seven', null]]);
		return new StrandedMoves(new UserFolderResolver($this->treeRoot()), $mimeTypes, $this->fileAudit(), $this->nameLock());
	}

	/** @return list<int> */
	private function found(): array {
		return array_map(static fn (File $file): int => $file->getId(), $this->stranded()->find($this->treeUser()));
	}

	private function restore(int $fileId): string {
		return $this->stranded()->restore($this->treeFile($fileId));
	}

	// spec: MOVE-002.19
	public function testFindsBothFormsAnywhereInTheUsersFilesAndNothingElse(): void {
		$this->addFiles([
			4 => '/Out/.honeycomb-4-B.JPG',
			5 => '/Out/2026/.honeycomb-5',
			6 => '/Out/.honeycomb-notes',
			7 => '/Out/B.JPG',
			8 => '/Out/.honeycomb-12-',
			9 => '/Out/x.honeycomb-9-B.JPG',
		]);
		$this->addFolder('/Out/.honeycomb-10-Folder');

		$this->assertSame([4, 5], $this->found());
	}

	// spec: MOVE-002.19
	public function testFindsNothingInACleanLibrary(): void {
		$this->addFiles([7 => '/Out/B.JPG']);

		$this->assertSame([], $this->found());
	}

	// spec: MOVE-002.19
	public function testRestoresTheNewFormToItsNameInItsFolderUnderItsFileId(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);

		$this->assertSame('B.JPG', $this->restore(4));

		$this->assertSame('/Out/B.JPG', $this->files[4]);
		$this->assertSame(['move 4 /Out/B.JPG'], $this->log);
		$this->assertSame([], $this->trashed);
	}

	// spec: MOVE-002.19
	public function testRestoresANameThatHoldsTheSeparatorWhole(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-2026-05-01 trip.JPG']);

		$this->assertSame('2026-05-01 trip.JPG', $this->restore(4));
	}

	// spec: MOVE-002.19
	public function testRestoresTheOldFormWithTheExtensionOfItsMimeType(): void {
		$this->addFiles([5 => '/Out/.honeycomb-5']);
		$this->mimes[5] = 'image/x-fuji-raf';

		$this->assertSame('recovered-5.raf', $this->restore(5));

		$this->assertSame('/Out/recovered-5.raf', $this->files[5]);
	}

	// spec: MOVE-002.19
	public function testRestoresTheOldFormWithTheFirstExtensionOfItsMimeType(): void {
		$this->addFiles([5 => '/Out/.honeycomb-5']);
		$this->mimes[5] = 'image/jpeg';

		$this->assertSame('recovered-5.jpg', $this->restore(5));
	}

	// spec: MOVE-002.19
	public function testRestoresTheOldFormOfAnUnknownMimeTypeWithoutExtension(): void {
		$this->addFiles([5 => '/Out/.honeycomb-5']);
		$this->mimes[5] = 'application/octet-stream';

		$this->assertSame('recovered-5', $this->restore(5));
	}

	// spec: MOVE-002.19
	public function testRestoresTheOldFormOfANumericExtensionAsAName(): void {
		$this->addFiles([5 => '/Out/.honeycomb-5']);
		$this->mimes[5] = 'application/x-seven';

		$this->assertSame('recovered-5.7', $this->restore(5));
	}

	// spec: MOVE-002.20
	public function testATakenNameGetsTheRecoveredNameAndNothingIsOverwritten(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 7 => '/Out/B.JPG']);

		$this->assertSame('B (recovered 4).JPG', $this->restore(4));

		$this->assertSame(['/Out/B (recovered 4).JPG', '/Out/B.JPG'], [$this->files[4], $this->files[7]]);
	}

	// spec: MOVE-002.20
	public function testATakenNameWithoutExtensionGetsTheRecoveredName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-README', 7 => '/Out/README']);

		$this->assertSame('README (recovered 4)', $this->restore(4));
	}

	// spec: MOVE-002.20
	public function testTwoStrandedFilesOfOneNameGetDistinctNames(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 14 => '/Out/.honeycomb-14-B.JPG']);

		$stranded = $this->stranded();
		$names = array_map($stranded->restore(...), $stranded->find($this->treeUser()));

		$this->assertSame(['B.JPG', 'B (recovered 14).JPG'], $names);
		$this->assertSame(['/Out/B.JPG', '/Out/B (recovered 14).JPG'], [$this->files[4], $this->files[14]]);
	}

	// spec: MOVE-002.20
	public function testBothNamesTakenFailsAndTheFileKeepsItsTemporaryName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 7 => '/Out/B.JPG', 8 => '/Out/B (recovered 4).JPG']);

		try {
			$this->restore(4);
			$this->fail('A restore onto two taken names must fail');
		} catch (AlreadyExistsException $e) {
			$this->assertSame('B (recovered 4).JPG', $e->getMessage());
		}

		$this->assertSame('/Out/.honeycomb-4-B.JPG', $this->files[4]);
		$this->assertSame([], $this->log);
	}

	// spec: MOVE-002.19
	public function testAFileThatMayNotBeMovedKeepsItsTemporaryName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->moveFailures[4] = new NotPermittedException('read-only share');

		$this->expectExceptionObject(new NotPermittedException('read-only share'));
		try {
			$this->restore(4);
		} finally {
			$this->assertSame('/Out/.honeycomb-4-B.JPG', $this->files[4]);
		}
	}

	// spec: MOVE-002.20
	public function testANameAnotherRequestHoldsIsLeftAloneAndTheFileKeepsItsTemporaryName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->nameLock()->hold($this->treeFile(4)->getParent(), 'B.JPG');

		try {
			$this->restore(4);
			$this->fail('A restore onto a held name must fail');
		} catch (LockedException) {
			$this->assertSame('/Out/.honeycomb-4-B.JPG', $this->files[4]);
			$this->assertSame([], $this->log);
			$this->assertSame([['action' => 'move', 'user' => 'alice', 'fileId' => 4, 'result' => 'locked']], $this->recorder()->lines());
		}
	}

	// spec: MOVE-002.20
	public function testTheRenameHoldsTheNameAndFreesItAfterwards(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$folder = $this->treeFile(4)->getParent();
		$held = null;
		$this->afterMove[4] = function () use ($folder, &$held): void {
			$held = $this->nameLock()->isHeld($folder, 'B.JPG');
		};

		$this->restore(4);

		$this->assertTrue($held);
		$this->assertFalse($this->nameLock()->isHeld($folder, 'B.JPG'));
	}

	// spec: MOVE-002.20
	public function testTheRecoveredNameIsHeldForItsRenameToo(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 7 => '/Out/B.JPG']);
		$this->nameLock()->hold($this->treeFile(4)->getParent(), 'B (recovered 4).JPG');

		$this->expectException(LockedException::class);
		try {
			$this->restore(4);
		} finally {
			$this->assertSame(['/Out/.honeycomb-4-B.JPG', '/Out/B.JPG'], [$this->files[4], $this->files[7]]);
			$this->assertSame([], $this->log);
		}
	}

	// spec: MOVE-002.19
	public function testABrieflyLockedFileIsWaitedForAndRestored(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->heldLocks[4] = 1;

		$this->assertSame('B.JPG', $this->restore(4));

		$this->assertSame('/Out/B.JPG', $this->files[4]);
	}

	// spec: MOVE-002.19
	public function testALockedFileKeepsItsTemporaryName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->heldLocks[4] = PHP_INT_MAX;

		$this->expectException(LockedException::class);
		try {
			$this->restore(4);
		} finally {
			$this->assertSame('/Out/.honeycomb-4-B.JPG', $this->files[4]);
		}
	}

	public function testARestoredFileLogsOneMoveLineWithItsFolderAndNoName(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);

		$this->restore(4);

		$this->assertSame([['action' => 'move', 'user' => 'alice', 'fileId' => 4, 'result' => 'moved', 'targetFolderId' => $this->folders['/Out']]], $this->recorder()->lines());
	}

	public function testAFileThatCannotBeRestoredLogsTheFailureAndRethrows(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->moveFailures[4] = new \OCP\Files\NotPermittedException();

		try {
			$this->restore(4);
			$this->fail('The restore must fail');
		} catch (\OCP\Files\NotPermittedException) {
			$this->assertSame([['action' => 'move', 'user' => 'alice', 'fileId' => 4, 'result' => 'notPermitted']], $this->recorder()->lines());
		}
	}

	public function testNoLineWhenTheAuditIsOff(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->auditLog = 'no';

		$this->assertSame('B.JPG', $this->restore(4));

		$this->assertSame([], $this->recorder()->lines());
	}

	public function testALoggerThatThrowsLeavesTheRestoreAsItIs(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG']);
		$this->recorder()->failure = new \RuntimeException('log full');

		$this->assertSame('B.JPG', $this->restore(4));
	}
}
