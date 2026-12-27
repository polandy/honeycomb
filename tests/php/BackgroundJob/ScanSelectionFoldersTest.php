<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\ScanSelectionFolders;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\Tests\SelectionFolders\ScanRunsFixture;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ScanSelectionFoldersTest extends TestCase {
	use FakeActor;
	use ScanRunsFixture;

	#[\Override]
	protected function setUp(): void {
		$this->setUpRuns();
	}

	private function runCron(?LoggerInterface $logger = null): void {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): ?IUser => $uid === 'gone' ? null : $this->user($uid));
		$cron = new ScanSelectionFolders($this->runTime(), $this->scans(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $logger ?? $this->createStub(LoggerInterface::class));
		(new \ReflectionMethod($cron, 'run'))->invoke($cron, null);
	}

	// spec: SELFOLDERS-002.16
	public function testACronRunFinishesAScanNoPageTouches(): void {
		$this->scans()->start($this->user(), [100]);

		$this->runCron();

		$latest = $this->scans()->latest($this->user());
		$this->assertSame('done', $latest['scan']['state'] ?? null);
		$this->assertSame(['documentId' => 0, 'contentHash' => 1, 'exif' => 0, 'left' => 4], $latest['scan']['counts'] ?? null);
		$this->assertSame([true], array_column($latest['folders'], 'scanned'));
	}

	// spec: SELFOLDERS-002.16, SELFOLDERS-002.39
	public function testACronRunGoesOnWithEveryUsersScan(): void {
		$this->scans()->start($this->user(), [100]);
		$this->scans()->start($this->user('bert'), [100]);

		$this->runCron();

		$this->assertSame(['done', 'done'], [$this->state(), $this->state('bert')]);
	}

	// spec: SELFOLDERS-002.15
	public function testACronRunLeavesAPausedScanAlone(): void {
		$scanId = $this->scans()->start($this->user(), [100])['scanId'];
		$this->scans()->pause($this->user(), $scanId);

		$this->runCron();

		$this->assertSame('paused', $this->state());
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.39
	public function testTheRunOfAUserThatIsGoneIsForgotten(): void {
		$this->scans()->start($this->user('gone'), [100]);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Forgot the selection-folders scan of a user that does not exist', ['user' => 'gone']);

		$this->runCron($logger);

		$this->assertNull($this->runStore->load('gone', ScanRuns::KIND));
		$this->assertSame([], $this->reader->reads);
	}
}
