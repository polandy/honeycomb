<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\HashLibraryFiles;
use OCA\Honeycomb\BackgroundJob\ScanLibraryFolders;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Folder\LibraryFolderService;
use OCA\Honeycomb\Service\Listing\CaptureTimes;
use OCA\Honeycomb\Service\Listing\RawHeaderBackfill;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Stats\StatsDay;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ScanLibraryFoldersTest extends TestCase {
	use FakeFiles;

	private FakeLibraryFiles $files;
	private FakeFolderSummaryStore $summaries;
	/** @var list<array{string, mixed}> the class and argument of each job queued */
	private array $queued = [];
	/** @var list<array{string, mixed}> the jobs the job list holds already */
	private array $held = [];
	/** @var list<string> the warnings logged */
	private array $warnings = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->summaries = new FakeFolderSummaryStore();
	}

	/** @param array<string, \OCP\Files\Node|\Throwable> $nodes */
	private function runJob(array $nodes, mixed $argument = ['userId' => 'alice', 'root' => '/Photos']): void {
		$metadata = $this->createStub(IFilesMetadataManager::class);
		$metadata->method('getMetadataForFiles')->willReturn([]);
		$metadata->method('getMetadata')->willReturn($this->createStub(IFilesMetadata::class));
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->queued[] = [$class, $argument];
		});
		$jobs->method('has')->willReturnCallback(fn (string $class, mixed $argument): bool => in_array([$class, $argument], $this->held, true));
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_800_000_000);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturn('');
		$service = new LibraryFolderService(new LibraryRoot(new UserFolderResolver($this->rootWith($nodes))), $this->files, $this->summaries, new FakeFolderDoneStore(), new CaptureTimes($metadata), new RawHeaderBackfill($metadata, $jobs, new SettingsService($config)), $time, new StatsDay($config, $time), new FakeFlagStore());
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $userId): ?\OCP\IUser => $userId === 'alice' ? $this->user() : null);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message): void {
			$this->warnings[] = $message;
		});
		$job = new ScanLibraryFolders($time, $users, $service, $jobs, $logger);
		(new \ReflectionMethod($job, 'run'))->invoke($job, $argument);
	}

	private function stale(int $count): void {
		$this->files->folders = array_map(static fn (int $id): LibraryFolder => new LibraryFolder($id, sprintf('/%04d', $id), "e-$id", Constants::PERMISSION_ALL), range(1, $count));
	}

	// spec: FOLDERS-005.27
	public function testScansUpToTenBatchesInOneRunAndQueuesNoScanWhenDone(): void {
		$this->stale(120);

		$this->runJob(['/Photos' => $this->folder('/Photos', fileId: 500)]);

		$this->assertCount(120, $this->summaries->rows);
		$this->assertNotContains(ScanLibraryFolders::class, array_column($this->queued, 0));
	}

	// spec: DUPLICATES-001.1
	public function testACompleteScanQueuesTheHashingOfItsRoot(): void {
		$this->stale(3);

		$this->runJob(['/Photos' => $this->folder('/Photos', fileId: 500)]);

		$this->assertSame([[HashLibraryFiles::class, ['userId' => 'alice', 'root' => '/Photos']]], $this->queued);
	}

	// spec: DUPLICATES-001.1
	public function testAHashingQueuedForTheRootAlreadyIsNotQueuedTwice(): void {
		$this->stale(3);
		$this->held = [[HashLibraryFiles::class, ['userId' => 'alice', 'root' => '/Photos']]];

		$this->runJob(['/Photos' => $this->folder('/Photos', fileId: 500)]);

		$this->assertSame([], $this->queued);
	}

	// spec: FOLDERS-005.27, DUPLICATES-001.1
	public function testQueuesItselfAgainWhileFoldersStayStale(): void {
		$this->stale(600);

		$this->runJob(['/Photos' => $this->folder('/Photos', fileId: 500)]);

		$this->assertCount(500, $this->summaries->rows);
		$this->assertSame([[ScanLibraryFolders::class, ['userId' => 'alice', 'root' => '/Photos']]], $this->queued);
	}

	// spec: FOLDERS-005.27
	public function testAGoneRootIsLoggedAndQueuesNothing(): void {
		$this->stale(3);

		$this->runJob([], ['userId' => 'alice', 'root' => '/Gone']);

		$this->assertSame([], $this->queued);
		$this->assertSame(['Library scan job for a root that cannot be scanned'], $this->warnings);
	}

	// spec: FOLDERS-005.27
	public function testAMalformedArgumentOrAnUnknownUserIsLoggedAndScansNothing(): void {
		$this->stale(3);
		$nodes = ['/Photos' => $this->folder('/Photos', fileId: 500)];

		$this->runJob($nodes, ['userId' => 7, 'root' => '/Photos']);
		$this->runJob($nodes, ['userId' => 'carol', 'root' => '/Photos']);

		$this->assertSame([], $this->queued);
		$this->assertSame([], $this->summaries->rows);
		$this->assertSame(['Library scan job without a user and a root', 'Library scan job for a user that does not exist'], $this->warnings);
	}
}
