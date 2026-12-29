<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarCheck;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarTrash;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeFolderChildren;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\KeepsTrash;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\IAppConfig;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Builds the orphaned-sidecar trash job over a `FakeTree`, with a clock, locks, a store and switches the tests turn. */
trait OrphanedJobFixture {
	use FakeFolderChildren;
	use KeepsTrash;

	private FakeClock $jobClock;
	private FakeLocks $jobLocks;
	private FakeOrphanedTrashJobs $jobStore;
	private bool $trashBinOn = true;
	private bool $originalsProtected = false;
	private int $tokens = 0;

	private function setUpJob(): void {
		$this->jobClock = new FakeClock();
		$this->jobLocks = new FakeLocks();
		$this->jobStore = new FakeOrphanedTrashJobs();
	}

	private function jobTime(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->jobClock->now);
		return $time;
	}

	/** A job service as one request or cron run gets it; two of them share the store and the locks, as two processes do. */
	private function job(?LoggerInterface $logger = null): OrphanedSidecarJob {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(fn (string $app): bool => $app === 'files_trashbin' && $this->trashBinOn);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnArgument(3);
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturn('-1');
		$guardConfig = $this->createStub(IAppConfig::class);
		$guardConfig->method('getValueString')->willReturnCallback(fn (): string => $this->originalsProtected ? 'yes' : 'no');
		$logger ??= $this->createStub(LoggerInterface::class);
		$time = $this->jobTime();
		$lockWait = new LockWait($this->jobClock);
		$spacing = new TrashNameSpacing($time, $this->jobClock, new FakeLocks(), new FakeCacheFactory(), $lockWait, $logger);
		$originals = new OriginalsGuard($guardConfig, $logger);
		$trash = new OrphanedSidecarTrash(new UserPhotos(new UserFolderResolver($this->treeRoot())), $apps, new TrashBinGuard($userConfig, $appConfig), $spacing, $logger, $lockWait, $this->fileAudit(), $originals, $this->trashArrival(), new OrphanedSidecarCheck($this->treeChildren(), $this->treeMounts(), $logger));
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'token-' . ++$this->tokens);
		return new OrphanedSidecarJob($this->jobStore, $trash, new UserJobLock($this->jobLocks, $lockWait, new FakeTransactions(), $logger), $time, $random, $apps, $originals, $logger);
	}

	/**
	 * The confirmed form of sidecars: file id, listed etag, path and size.
	 * @return list<array{fileId: int, etag: string, path: string, size: int}>
	 */
	private function confirmed(int ...$fileIds): array {
		return array_values(array_map(fn (int $id): array => ['fileId' => $id, 'etag' => "etag-$id", 'path' => $this->files[$id] ?? "/gone-$id.xmp", 'size' => 100 * $id], $fileIds));
	}
}
