<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\TrashOrphanedSidecars;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCA\Honeycomb\Tests\Service\Trash\OrphanedJobFixture;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TrashOrphanedSidecarsTest extends TestCase {
	use FakeActor;
	use FakeTree;
	use OrphanedJobFixture;
	use RecordsAudit;

	#[\Override]
	protected function setUp(): void {
		$this->setUpJob();
	}

	private function cron(?LoggerInterface $logger = null): TrashOrphanedSidecars {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): ?IUser => $uid === 'alice' ? $this->treeUser() : null);
		return new TrashOrphanedSidecars($this->jobTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $logger ?? $this->createStub(LoggerInterface::class));
	}

	private function runCron(TrashOrphanedSidecars $cron): void {
		(new \ReflectionMethod($cron, 'run'))->invoke($cron, null);
	}

	// spec: XMP-009.27
	public function testACronRunGoesOnWithAJobNoPageRuns(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));

		$this->runCron($this->cron());

		$this->assertSame([1, 2], $this->trashed);
		$this->assertSame('done', $this->job()->status($this->treeUser())['job']['state'] ?? null);
	}

	// spec: XMP-009.27
	public function testTheJobOfAUserThatNoLongerExistsIsForgotten(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->jobStore->stored['bob'] = $this->jobStore->stored['alice'];
		unset($this->jobStore->stored['alice']);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Forgot the orphaned-sidecar trash job of a user that does not exist', ['user' => 'bob']);

		$this->runCron($this->cron($logger));

		$this->assertSame([], $this->jobStore->stored());
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.31
	public function testTheFileSystemIsTornDownBeforeEachUsersJob(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1, 2));
		$this->jobStore->stored['bob'] = $this->jobStore->stored['alice'];
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): IUser => $uid === 'alice' ? $this->treeUser() : $bob);
		$trashedBefore = [];
		$setup = $this->createStub(ISetupManager::class);
		$setup->method('tearDown')->willReturnCallback(function () use (&$trashedBefore): void {
			$trashedBefore[] = $this->trashed;
		});

		$this->runCron(new TrashOrphanedSidecars($this->jobTime(), $this->job(), $users, $this->actingUser(), $setup, $this->createStub(LoggerInterface::class)));

		$this->assertSame([[], [1, 2]], $trashedBefore);
	}

	// spec: XMP-009.27
	public function testAJobThatCannotGoOnIsLoggedAndTheRunEnds(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->jobLocks->held[OrphanedSidecarJob::lockKey('alice')] = true;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('An orphaned-sidecar trash job could not go on', $this->callback(static fn (array $context): bool => $context['user'] === 'alice'));

		$this->runCron($this->cron($logger));

		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.27
	public function testARunMovesNoMoreOnceItsTimeIsUsedUp(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->jobStore->stored = ['zed' => $this->jobStore->stored['alice']] + $this->jobStore->stored;
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(function (): ?IUser {
			$this->jobClock->now += TrashOrphanedSidecars::BUDGET_SECONDS;
			return null;
		});
		$cron = new TrashOrphanedSidecars($this->jobTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $this->createStub(LoggerInterface::class));

		$this->runCron($cron);

		$this->assertSame([], $this->trashed);
		$this->assertArrayHasKey('alice', $this->jobStore->stored);
	}

	// spec: XMP-009.33
	public function testEachUsersSidecarsAreTrashedInThatUsersNameAndNobodyIsNamedAfter(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/Q/b.xmp']);
		$this->job()->start($this->treeUser(), '/Q', $this->confirmed(2));
		$this->jobStore->stored['bob'] = $this->jobStore->stored['alice'];
		unset($this->jobStore->stored['alice']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): IUser => $uid === 'alice' ? $this->treeUser() : $bob);
		$actors = [];
		foreach ([1, 2] as $id) {
			$this->afterDelete[$id] = function () use ($id, &$actors): void {
				$actors[$id] = $this->actor;
			};
		}

		$this->runCron(new TrashOrphanedSidecars($this->jobTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $this->createStub(LoggerInterface::class)));

		ksort($actors);
		$this->assertSame([1 => 'alice', 2 => 'bob'], $actors);
		$this->assertNull($this->actor);
	}

	// spec: XMP-009.33
	public function testNobodyStaysNamedAfterAStepThatThrows(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->job()->start($this->treeUser(), '/P', $this->confirmed(1));
		$this->jobLocks->held[OrphanedSidecarJob::lockKey('alice')] = true;
		$logger = $this->createMock(LoggerInterface::class);
		$seen = 'unset';
		$logger->expects($this->once())->method('error')->willReturnCallback(function () use (&$seen): void {
			$seen = $this->actor;
		});

		$this->runCron($this->cron($logger));

		$this->assertNull($seen);
		$this->assertNull($this->actor);
	}
}
