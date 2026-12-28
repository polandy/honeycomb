<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCP\Files\AlreadyExistsException;
use OCP\Files\GenericFileException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class MoveServiceTest extends TestCase {
	use MoveFixture;

	// spec: MOVE-002.2
	public function testMovesEveryFileOfEachPictureIntoCreatedFoldersWithTheSidecarsLast(): void {
		$this->pair();
		$this->newIds[4] = 40;

		$results = $this->service()->move($this->treeUser(), self::request());

		$this->assertSame([
			[self::moved(3, '/Out/2026/X.RAF.xmp'), self::moved(1, '/Out/2026/X.RAF'), self::moved(2, '/Out/2026/X.JPG')],
			[self::moved(4, '/Out/B.JPG', 40)],
		], self::results($results));
		$this->assertSame([
			'mkdir /Out', 'mkdir /Out/2026', 'move 1 /Out/2026/X.RAF', 'move 2 /Out/2026/X.JPG', 'move 3 /Out/2026/X.RAF.xmp', 'move 4 /Out/B.JPG',
		], $this->log);
	}

	/** @return array<string, array{string, string}> */
	public static function checkFailures(): array {
		return [
			'a vanished or foreign file' => ['vanished', 'notFound'],
			'a file the listing does not list' => ['unlisted', 'notFound'],
			'a file changed since the listing' => ['changed', 'changed'],
			'a file the user may not delete' => ['undeletable', 'notPermitted'],
			'a taken target' => ['taken', 'exists'],
			'a target below a file' => ['belowFile', 'exists'],
			'a target folder without create permission' => ['readOnly', 'notPermitted'],
			'a target below a folder the user may not read' => ['unreadable', 'notPermitted'],
		];
	}

	// spec: MOVE-002.3
	#[DataProvider('checkFailures')]
	public function testAFileThatFailsItsCheckLeavesTheWholePictureUntouched(string $case, string $result): void {
		$this->pair();
		$this->addFiles([5 => '/Out/Taken.JPG', 6 => '/Out/File']);
		$this->addFolder('/Out/Locked');
		$this->addFolder('/Hidden/Deep');
		$target = match ($case) {
			'taken' => '/Out/Taken.JPG',
			'belowFile' => '/Out/File/X.JPG',
			'readOnly' => '/Out/Locked/X.JPG',
			'unreadable' => '/Hidden/Deep/X.JPG',
			default => '/Out/X.JPG',
		};
		match ($case) {
			'vanished' => $this->files = array_diff_key($this->files, [2 => true]),
			'unlisted' => $this->files[2] = '/In/A.txt',
			'undeletable' => $this->undeletable[2] = true,
			'readOnly' => $this->readOnly['/Out/Locked'] = true,
			'unreadable' => $this->unreadable['/Hidden'] = true,
			default => null,
		};
		$jpeg = ['fileId' => 2, 'etag' => $case === 'changed' ? 'etag-old' : 'etag-2', 'path' => $target];

		$results = $this->service()->move($this->treeUser(), [[self::to(1, '/Out/X.RAF'), $jpeg], [self::to(4, '/Out/B.JPG')]]);

		$this->assertSame([
			[self::failedFile(1, 'skipped'), self::failedFile(2, $result)],
			[self::moved(4, '/Out/B.JPG')],
		], self::results($results));
		$this->assertSame('/In/A.RAF', $this->files[1]);
		$this->assertSame(['move 4 /Out/B.JPG'], $this->log);
	}

	/** @return array<string, array{\Throwable, string}> */
	public static function moveFailures(): array {
		return [
			'no permission' => [new NotPermittedException(), 'notPermitted'],
			'vanished meanwhile' => [new NotFoundException(), 'notFound'],
			'taken meanwhile' => [new AlreadyExistsException(), 'exists'],
			'a storage error' => [new GenericFileException('disk full'), 'failed'],
		];
	}

	// spec: MOVE-002.4
	#[DataProvider('moveFailures')]
	public function testAFailedMoveMovesThePictureBackAndIsLogged(\Throwable $failure, string $result): void {
		$this->pair();
		$this->moveFailures[2] = $failure;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('A file could not be moved', ['fileId' => 2, 'result' => $result, 'exception' => $failure]);

		$results = $this->service(logger: $logger)->move($this->treeUser(), self::request());

		$this->assertSame([
			[self::failedFile(3, 'skipped'), self::failedFile(1, 'movedBack'), self::failedFile(2, $result)],
			[self::moved(4, '/Out/B.JPG')],
		], self::results($results));
		$this->assertSame(['/In/A.RAF', '/In/A.JPG', '/In/A.RAF.xmp'], [$this->files[1], $this->files[2], $this->files[3]]);
	}

	// spec: MOVE-002.4
	public function testAFailedMoveRemovesTheFoldersItCreatedLastFirst(): void {
		$this->pair();
		$this->moveFailures[2] = new NotPermittedException();

		$this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame(['mkdir /Out', 'mkdir /Out/2026', 'move 1 /Out/2026/X.RAF', 'move 1 /In/A.RAF', 'rmdir /Out/2026', 'rmdir /Out'], $this->log);
	}

	// spec: MOVE-002.23
	public function testAFailedMoveKeepsACreatedFolderThatHoldsWhatTheUserCannotSee(): void {
		$this->pair();
		$this->moveFailures[2] = new NotPermittedException();
		// The fake tree numbers new folders from here: first /Out, then /Out/2026.
		$this->folderCache()->holding = [2000 + count($this->folders) + 1];

		$this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame(['mkdir /Out', 'mkdir /Out/2026', 'move 1 /Out/2026/X.RAF', 'move 1 /In/A.RAF'], $this->log);
	}

	// spec: MOVE-002.23
	public function testAFailedMoveKeepsTheCreatedFoldersWhenTheirContentCannotBeRead(): void {
		$this->pair();
		$this->moveFailures[2] = new NotPermittedException();
		$this->folderCache()->fails = true;

		$results = $this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([[self::failedFile(3, 'skipped'), self::failedFile(1, 'movedBack'), self::failedFile(2, 'notPermitted')]], self::results($results));
		$this->assertSame(['mkdir /Out', 'mkdir /Out/2026', 'move 1 /Out/2026/X.RAF', 'move 1 /In/A.RAF'], $this->log);
	}

	// spec: MOVE-002.4
	public function testAFailedMoveKeepsAFolderThatExistedBefore(): void {
		$this->pair();
		$this->addFolder('/Out');
		$this->moveFailures[2] = new NotPermittedException();

		$this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame(['mkdir /Out/2026', 'move 1 /Out/2026/X.RAF', 'move 1 /In/A.RAF', 'rmdir /Out/2026'], $this->log);
	}

	// spec: MOVE-002.4
	public function testAFileThatCannotGoBackStaysMovedAndIsLogged(): void {
		$this->pair();
		$this->newIds[1] = 10;
		$this->moveFailures[3] = new NotPermittedException();
		$this->moveFailures[10] = new NotPermittedException('X.RAF');
		$warnings = [];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->exactly(2))->method('warning')->willReturnCallback(function (string $message, array $context) use (&$warnings): void {
			$warnings[] = [$message, $context['fileId']];
		});

		$results = $this->service(logger: $logger)->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([[self::failedFile(3, 'notPermitted'), self::moved(1, '/Out/2026/X.RAF', 10), self::failedFile(2, 'movedBack')]], self::results($results));
		$this->assertSame(['/Out/2026/X.RAF', '/In/A.JPG'], [$this->files[10], $this->files[2]]);
		$this->assertSame([['A file could not be moved', 3], ['A moved file could not be moved back', 10]], $warnings);
		$this->assertSame([], array_filter($this->log, static fn (string $entry): bool => str_starts_with($entry, 'rmdir')));
	}

	// spec: MOVE-002.4
	public function testAFailedMoveReportsAFileAlreadyInPlaceAsMoved(): void {
		$this->addFiles([1 => '/Out/X.RAF', 2 => '/In/A.JPG', 3 => '/In/A.xmp', 4 => '/In/A.RAF.xmp']);
		$this->moveFailures[4] = new NotPermittedException();

		$results = $this->service()->move($this->treeUser(), [[self::to(1, '/Out/X.RAF'), self::to(2, '/Out/X.JPG'), self::to(3, '/Out/X.xmp'), self::to(4, '/Out/X.RAF.xmp')]]);

		$this->assertSame([[self::moved(1, '/Out/X.RAF'), self::failedFile(2, 'movedBack'), self::failedFile(3, 'movedBack'), self::failedFile(4, 'notPermitted')]], self::results($results));
		$this->assertSame(['move 2 /Out/X.JPG', 'move 3 /Out/X.xmp', 'move 3 /In/A.xmp', 'move 2 /In/A.JPG'], $this->log);
	}

	// spec: MOVE-002.4
	public function testAnUnexpectedFailureIsReportedAsFailedAfterTheMovedFilesGoBack(): void {
		$this->pair();
		$this->moveFailures[2] = new \LogicException('bug');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A file could not be moved', ['fileId' => 2, 'exception' => $this->moveFailures[2]]);

		$results = self::results($this->service(logger: $logger)->move($this->treeUser(), self::request()));

		$this->assertSame(['skipped', 'movedBack', 'failed'], array_column($results[0], 'result'));
		$this->assertSame(['/In/A.RAF', '/In/A.JPG'], [$this->files[1], $this->files[2]]);
	}

	// spec: MOVE-002.3
	public function testAFileThatCannotBeCheckedIsFailedAndTheOtherPictureStillMoves(): void {
		$this->pair();
		$this->etagFailures[2] = new GenericFileException('storage');

		$results = self::results($this->service()->move($this->treeUser(), self::request()));

		$this->assertSame(['skipped', 'skipped', 'failed'], array_column($results[0], 'result'));
		$this->assertSame('moved', $results[1][0]['result']);
		$this->assertSame(['/In/A.RAF', '/In/A.JPG', '/In/A.RAF.xmp'], [$this->files[1], $this->files[2], $this->files[3]]);
	}

	// spec: MOVE-002.8
	public function testAMalformedRequestTouchesNothing(): void {
		$this->pair();
		$this->expectException(InvalidRequestException::class);

		try {
			$this->service()->move($this->treeUser(), [[self::to(1, '/Out/../X.RAF')]]);
		} finally {
			$this->assertSame([], $this->log);
		}
	}

	// spec: MOVE-002.3
	public function testAFileLockedWhileItIsCheckedIsLockedAndLeavesThePictureUntouched(): void {
		$this->pair();
		$this->etagFailures[2] = new LockedException('/In/A.JPG');

		$results = self::results($this->service()->move($this->treeUser(), self::request()));

		$this->assertSame(['skipped', 'skipped', 'locked'], array_column($results[0], 'result'));
		$this->assertSame(['/In/A.RAF', '/In/A.JPG', '/In/A.RAF.xmp'], [$this->files[1], $this->files[2], $this->files[3]]);
	}

	// spec: MOVE-002.22
	public function testANameTakenWhileThePictureMovesIsNeverOverwritten(): void {
		$this->addFiles([1 => '/In/x.jpg', 2 => '/In/x.jpg.xmp']);
		$this->addFolder('/Out');
		$this->afterMove[1] = function (): void {
			$this->addFilesLater([50 => '/Out/x.jpg.xmp']);
		};

		$results = $this->service()->move($this->treeUser(), [[self::to(1, '/Out/x.jpg'), self::to(2, '/Out/x.jpg.xmp')]]);

		$this->assertSame([[self::failedFile(1, 'movedBack'), self::failedFile(2, 'exists')]], self::results($results));
		$this->assertSame([], $this->overwritten);
		$this->assertSame([1 => '/In/x.jpg', 2 => '/In/x.jpg.xmp', 50 => '/Out/x.jpg.xmp'], $this->filesById());
	}

	// spec: MOVE-002.22
	public function testAMoveBackNeverOverwritesAFileThatTookTheOldPath(): void {
		$this->addFiles([1 => '/In/x.jpg', 2 => '/In/x.jpg.xmp']);
		$this->addFolder('/Out');
		$this->afterMove[1] = function (): void {
			$this->addFilesLater([50 => '/In/x.jpg']);
		};
		$this->moveFailures[2] = new NotPermittedException();

		$results = $this->service()->move($this->treeUser(), [[self::to(1, '/Out/x.jpg'), self::to(2, '/Out/x.jpg.xmp')]]);

		$this->assertSame([[self::moved(1, '/Out/x.jpg'), self::failedFile(2, 'notPermitted')]], self::results($results));
		$this->assertSame([], $this->overwritten);
		$this->assertSame([1 => '/Out/x.jpg', 2 => '/In/x.jpg.xmp', 50 => '/In/x.jpg'], $this->filesById());
		$this->assertSame(['moved', 'notPermitted', 'exists'], array_column($this->recorder()->lines(), 'result'));
	}

	/** @return array<int, string> file id → path, by id */
	private function filesById(): array {
		$files = $this->files;
		ksort($files);
		return $files;
	}
}
