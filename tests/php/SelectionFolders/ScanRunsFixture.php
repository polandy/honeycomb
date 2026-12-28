<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\RunGuard;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStart;
use OCA\Honeycomb\SelectionFolders\ServerRuns;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Builds the scan's server run over the module's fakes; two services of it share the stores and locks, as two processes do. */
trait ScanRunsFixture {
	private FakeScanListing $listing;
	private FakePhotoReader $reader;
	private FakeScanStore $store;
	private FakeServerRunStore $runStore;
	private FakeClock $clock;
	private FakeLocks $locks;
	private int $ids = 0;

	/** Five copies and one library photo with chunks of two files, so a scan needs several chunks. */
	private function setUpRuns(): void {
		$this->listing = new FakeScanListing();
		$this->reader = new FakePhotoReader();
		$this->store = new FakeScanStore();
		$this->runStore = new FakeServerRunStore();
		$this->clock = new FakeClock(1_000);
		$this->locks = new FakeLocks();
		$this->listing->folders = [100 => '/selektion-trip-a-2010'];
		foreach (range(1, 5) as $id) {
			$this->listing->addCopy(100, $id, "/selektion-trip-a-2010/$id.jpg", "hash-$id");
		}
		$this->listing->addLibrary(10, '/Photos/IMG_1.jpg', 'hash-1');
	}

	private function runTime(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		return $time;
	}

	private function scans(?LoggerInterface $logger = null): ScanRuns {
		$service = $this->scanService();
		$runs = $this->serverRuns($logger ?? $this->createStub(LoggerInterface::class));
		return new ScanRuns($service, new ScanStart($service, new FakeLockingProvider()), $runs, new RunGuard($runs));
	}

	private function scanService(): ScanService {
		return new ScanService($this->store, $this->listing, $this->reader, $this->runTime(), $this->random(), new FakeVisualHashStore(), 2);
	}

	private function serverRuns(LoggerInterface $logger): ServerRuns {
		return new ServerRuns($this->runStore, new UserJobLock($this->locks, new LockWait($this->clock), new FakeTransactions(), $logger), $this->runTime(), $this->random(), $logger);
	}

	private function random(): ISecureRandom {
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'id-' . ++$this->ids);
		return $random;
	}

	private function user(string $uid = 'anna'): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($uid);
		return $user;
	}

	/** The state the user's run shows, null without one. */
	private function state(string $uid = 'anna'): ?string {
		return $this->scans()->current($this->user($uid))['state'] ?? null;
	}
}
