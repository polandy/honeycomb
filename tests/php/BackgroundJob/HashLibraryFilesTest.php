<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\HashLibraryFiles;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashCursors;
use OCA\Honeycomb\Service\Hash\LibraryHashing;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\Hash\FakeHashSource;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class HashLibraryFilesTest extends TestCase {
	use FakeFiles;

	private FakeLibraryFiles $files;
	private FakeHashSource $source;
	/** @var list<array{string, mixed}> the class and argument of each job queued */
	private array $queued = [];
	/** @var list<string> the warnings logged */
	private array $warnings = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->files->folders = [new LibraryFolder(500, '', 'r', Constants::PERMISSION_ALL)];
		$this->source = new FakeHashSource();
	}

	private function runJob(mixed $argument = ['userId' => 'alice', 'root' => '/Photos']): void {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_800_000_000);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnArgument(3);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message): void {
			$this->warnings[] = $message;
		});
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500)]);
		$hashing = new LibraryHashing(new LibraryRoot(new UserFolderResolver($root)), $this->files, new FakeContentHashStore(), new FakeVisualHashStore(), new FakeHashFailureStore(), $this->source, new SettingsService($config), new HashCursors($config), $time, $logger);
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $userId): ?\OCP\IUser => $userId === 'alice' ? $this->user() : null);
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->queued[] = [$class, $argument];
		});
		$job = new HashLibraryFiles($time, $users, $hashing, $jobs, $logger);
		(new \ReflectionMethod($job, 'run'))->invoke($job, $argument);
	}

	private function photos(int $count): void {
		foreach (range(1, $count) as $fileId) {
			$this->files->hashable[] = ['fileId' => $fileId, 'parent' => 500, 'name' => "p$fileId.jpg", 'size' => $fileId, 'etag' => "e$fileId"];
		}
	}

	// spec: DUPLICATES-001.6
	public function testQueuesItselfWhileWorkRemains(): void {
		$this->photos(LibraryHashing::SLICE + 1);

		$this->runJob();

		$this->assertCount(LibraryHashing::SLICE, $this->source->calls);
		$this->assertSame([[HashLibraryFiles::class, ['userId' => 'alice', 'root' => '/Photos']]], $this->queued);
	}

	// spec: DUPLICATES-001.6
	public function testQueuesNothingOnceTheLastPhaseIsDone(): void {
		$this->photos(3);

		$this->runJob();

		$this->assertSame(['visual 1', 'visual 2', 'visual 3'], $this->source->calls);
		$this->assertSame([], $this->queued);
	}

	// spec: DUPLICATES-001.8
	public function testAMalformedArgumentOrAnUnknownUserIsLoggedAndHashesNothing(): void {
		$this->photos(3);

		$this->runJob(['userId' => 7, 'root' => '/Photos']);
		$this->runJob(['userId' => 'alice']);
		$this->runJob(['userId' => 'carol', 'root' => '/Photos']);

		$this->assertSame([], $this->source->calls);
		$this->assertSame([], $this->queued);
		$this->assertSame(['Library hashing job without a user and a root', 'Library hashing job without a user and a root', 'Library hashing job for a user that does not exist'], $this->warnings);
	}

	// spec: DUPLICATES-001.8
	public function testAGoneRootIsLoggedAndQueuesNothing(): void {
		$this->photos(3);

		$this->runJob(['userId' => 'alice', 'root' => '/Gone']);

		$this->assertSame([], $this->source->calls);
		$this->assertSame([], $this->queued);
		$this->assertSame(['Library hashing job for a root that cannot be hashed'], $this->warnings);
	}
}
