<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\DeleteState;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarScan;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class DeleteStateTest extends TestCase {
	use FakeTree;

	private function tester(int $pageSize = OrphanedSidecarScan::PAGE_SIZE): CommandTester {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $id) => $id === 'alice' ? $this->treeUser() : null);
		return new CommandTester(new DeleteState($users, new OrphanedSidecarScan(new UserFolderResolver($this->treeRoot()), $pageSize)));
	}

	// spec: DELETE-004.1
	public function testListsEveryOrphanedSidecarWithItsFileIdAndTheCount(): void {
		$this->addFiles([1 => '/P/A.JPG', 2 => '/P/A.xmp', 3 => '/P/B.xmp', 4 => '/P/sub/C.xmp']);
		$tester = $this->tester();

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice']));

		$this->assertSame("3 /P/B.xmp\n4 /P/sub/C.xmp\n2 orphaned sidecars.\n", $tester->getDisplay());
	}

	// spec: DELETE-004.1
	public function testOneSidecarIsCountedInTheSingular(): void {
		$this->addFiles([3 => '/P/B.xmp']);
		$tester = $this->tester();
		$tester->execute(['user' => 'alice']);

		$this->assertSame("3 /P/B.xmp\n1 orphaned sidecar.\n", $tester->getDisplay());
	}

	// spec: DELETE-004.2
	public function testACleanLibrarySaysSo(): void {
		$this->addFiles([1 => '/P/A.JPG', 2 => '/P/A.xmp']);
		$tester = $this->tester();

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice']));

		$this->assertSame("No orphaned sidecars.\n", $tester->getDisplay());
	}

	// spec: DELETE-004.3
	public function testThePathNarrowsTheListing(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/Q/b.xmp']);
		$tester = $this->tester();
		$tester->execute(['user' => 'alice', 'path' => '/Q']);

		$this->assertSame("2 /Q/b.xmp\n1 orphaned sidecar.\n", $tester->getDisplay());
	}

	// spec: DELETE-004.3
	public function testAnUnknownUserFails(): void {
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'bob']));

		$this->assertSame("Unknown user: bob\n", $tester->getDisplay());
	}

	// spec: DELETE-004.3
	public function testAnUnknownPathFails(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$tester = $this->tester();

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice', 'path' => '/Nope']));

		$this->assertSame("Not a folder of alice: /Nope\n", $tester->getDisplay());
	}

	// spec: DELETE-004.4
	public function testListsTheSidecarsOfEveryPageOnce(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/2023/c.xmp', 4 => '/P/2024/d.xmp']);
		$tester = $this->tester(2);
		$tester->execute(['user' => 'alice', 'path' => '/P']);

		$this->assertSame("1 /P/a.xmp\n2 /P/b.xmp\n3 /P/2023/c.xmp\n4 /P/2024/d.xmp\n4 orphaned sidecars.\n", $tester->getDisplay());
	}
}
