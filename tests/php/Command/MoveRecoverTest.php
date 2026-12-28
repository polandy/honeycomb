<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\MoveRecover;
use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\Config\IUserConfig;
use OCP\Files\IMimeTypeDetector;
use OCP\Files\NotPermittedException;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class MoveRecoverTest extends TestCase {
	use FakeTree;
	use RecordsAudit;

	/** @var list<array{string, array<array-key, mixed>}> */
	private array $logged = [];

	/** @param list<string> $visitors the users who opened honeycomb */
	private function tester(array $visitors = ['alice']): CommandTester {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $id) => $id === 'alice' ? $this->treeUser() : null);
		$config = $this->createStub(IUserConfig::class);
		$config->method('searchUsersByValueBool')->willReturnCallback(static fn (): \Generator => yield from $visitors);
		$mimeTypes = $this->createStub(IMimeTypeDetector::class);
		$mimeTypes->method('getAllMappings')->willReturn(['jpg' => ['image/jpeg', null]]);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('info')->willReturnCallback(function (string $message, array $context): void {
			$this->logged[] = [$message, $context];
		});
		$logger->method('warning')->willReturnCallback(function (string $message, array $context): void {
			unset($context['exception']);
			$this->logged[] = [$message, $context];
		});
		return new CommandTester(new MoveRecover($users, new AppVisits($config), new StrandedMoves(new UserFolderResolver($this->treeRoot()), $mimeTypes, $this->fileAudit(), $this->nameLock()), $logger));
	}

	private function strand(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 5 => '/Out/.honeycomb-5']);
		$this->mimes[5] = 'image/jpeg';
	}

	// spec: MOVE-002.19
	public function testADryRunListsEveryStrandedFileAndRenamesNothing(): void {
		$this->strand();
		$tester = $this->tester();

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', '--dry-run' => true]));

		$this->assertSame([], $this->log);
		$this->assertSame("4 2001 /alice/files/Out/.honeycomb-4-B.JPG\n5 2001 /alice/files/Out/.honeycomb-5\nDry run: 2 stranded files, nothing was renamed.\n", $tester->getDisplay());
	}

	// spec: MOVE-002.19
	public function testRestoresEveryStrandedFileAndLogsItsIdsWithoutPath(): void {
		$this->strand();
		$tester = $this->tester();

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice']));

		$this->assertSame(['move 4 /Out/B.JPG', 'move 5 /Out/recovered-5.jpg'], $this->log);
		$this->assertSame("4 2001 /alice/files/Out/.honeycomb-4-B.JPG -> B.JPG\n5 2001 /alice/files/Out/.honeycomb-5 -> recovered-5.jpg\nRestored 2 of 2 stranded files.\n", $tester->getDisplay());
		$this->assertSame([['A stranded file was restored', ['fileId' => 4, 'folderFileId' => 2001]], ['A stranded file was restored', ['fileId' => 5, 'folderFileId' => 2001]]], $this->logged);
	}

	// spec: MOVE-002.19
	public function testACleanLibrarySaysSo(): void {
		$this->addFiles([7 => '/Out/B.JPG']);
		$tester = $this->tester();

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice']));

		$this->assertSame("No stranded files.\n", $tester->getDisplay());
	}

	// spec: MOVE-002.19
	public function testALockedFileFailsTheCommandAndTheOthersGoOn(): void {
		$this->strand();
		$this->heldLocks[4] = PHP_INT_MAX;
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice']));

		$this->assertSame(['move 5 /Out/recovered-5.jpg'], $this->log);
		$this->assertSame('/Out/.honeycomb-4-B.JPG', $this->files[4]);
		$this->assertSame("4 2001 /alice/files/Out/.honeycomb-4-B.JPG: locked\n5 2001 /alice/files/Out/.honeycomb-5 -> recovered-5.jpg\nRestored 1 of 2 stranded files.\n", $tester->getDisplay());
		$this->assertSame(['A stranded file could not be restored', ['fileId' => 4, 'folderFileId' => 2001, 'result' => 'locked']], $this->logged[0]);
	}

	// spec: MOVE-002.19
	public function testAFileOnAStorageTheUserMayNotChangeFailsTheCommand(): void {
		$this->strand();
		$this->moveFailures[5] = new NotPermittedException('read-only');
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice']));

		$this->assertStringContainsString("5 2001 /alice/files/Out/.honeycomb-5: notPermitted\n", $tester->getDisplay());
		$this->assertSame(['move 4 /Out/B.JPG'], $this->log);
	}

	// spec: MOVE-002.20
	public function testBothNamesTakenFailsAsExists(): void {
		$this->addFiles([4 => '/Out/.honeycomb-4-B.JPG', 7 => '/Out/B.JPG', 8 => '/Out/B (recovered 4).JPG']);
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice']));

		$this->assertSame("4 2001 /alice/files/Out/.honeycomb-4-B.JPG: exists\nRestored 0 of 1 stranded file.\n", $tester->getDisplay());
		$this->assertSame([], $this->log);
	}

	// spec: MOVE-002.19
	public function testAllGoesThroughEveryUserWhoOpenedHoneycomb(): void {
		$this->strand();
		$tester = $this->tester(['ghost', 'alice']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--dry-run' => true]));

		$this->assertSame("4 2001 /alice/files/Out/.honeycomb-4-B.JPG\n5 2001 /alice/files/Out/.honeycomb-5\nDry run: 2 stranded files, nothing was renamed.\n", $tester->getDisplay());
	}

	// spec: MOVE-002.19
	public function testAnUnknownUserFails(): void {
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'bob']));

		$this->assertSame("Unknown user: bob\n", $tester->getDisplay());
	}

	// spec: MOVE-002.19
	public function testNeedsAUserOrAllButNotBoth(): void {
		$this->strand();
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute([]));
		$this->assertSame("Name a user or --all.\n", $tester->getDisplay());
		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice', '--all' => true]));
		$this->assertSame("Name a user or --all.\n", $tester->getDisplay());
		$this->assertSame([], $this->log);
	}

	// spec: MOVE-002.19
	public function testTheHelpSaysItRestoresWhileTheOriginalsAreProtected(): void {
		$command = new MoveRecover($this->createStub(IUserManager::class), new AppVisits($this->createStub(IUserConfig::class)), new StrandedMoves(new UserFolderResolver($this->treeRoot()), $this->createStub(IMimeTypeDetector::class), $this->fileAudit(), $this->nameLock()), $this->createStub(LoggerInterface::class));

		$this->assertSame('honeycomb:move:recover', $command->getName());
		$this->assertStringContainsString('also while the originals are protected', $command->getDescription());
	}
}
