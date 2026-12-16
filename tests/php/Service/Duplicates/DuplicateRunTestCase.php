<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\BackgroundJob\HashLibraryFiles;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Duplicates\DuplicateRun;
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
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** A DuplicateRun over fakes: alice's library roots, files, hashes and the job list. */
abstract class DuplicateRunTestCase extends TestCase {
	use FakeFiles;

	protected FakeLibraryFiles $files;
	protected FakeContentHashStore $contentHashes;
	protected FakeVisualHashStore $visualHashes;
	protected FakeHashFailureStore $failures;
	/** @var array<string, string> alice's user config of the app, by key */
	protected array $config = [];
	/** @var list<array{string, mixed}> the jobs of the list */
	protected array $jobs = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->files->folders = [new LibraryFolder(500, '', 'r', Constants::PERMISSION_ALL), new LibraryFolder(501, '/2026', 'f', Constants::PERMISSION_ALL)];
		$this->contentHashes = new FakeContentHashStore();
		$this->visualHashes = new FakeVisualHashStore();
		$this->failures = new FakeHashFailureStore();
		$this->config['library_roots'] = '["/Photos"]';
	}

	/** Adds a photo file of the root's folder. */
	protected function hashable(int $fileId, string $name, int $size): void {
		$this->files->hashable[] = ['fileId' => $fileId, 'parent' => 501, 'name' => $name, 'size' => $size, 'etag' => "e$fileId"];
	}

	/** Queues the hashing of `$root`, as the scan does. */
	protected function queue(string $root): void {
		$this->jobs[] = [HashLibraryFiles::class, ['userId' => 'alice', 'root' => $root]];
	}

	protected function alice(): IUser {
		return $this->user();
	}

	protected function duplicateRun(): DuplicateRun {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $userId, string $app, string $key, string $default = ''): string => $this->config[$key] ?? $default);
		$config->method('setValueString')->willReturnCallback(function (string $userId, string $app, string $key, string $value): bool {
			$this->config[$key] = $value;
			return true;
		});
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_000);
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500), '/Archive' => $this->folder('/Archive', fileId: 600)]);
		$settings = new SettingsService($config);
		$hashing = new LibraryHashing(new LibraryRoot(new UserFolderResolver($root)), $this->files, $this->contentHashes, $this->visualHashes, $this->failures, new FakeHashSource(), $settings, new HashCursors($config), $time, $this->createStub(LoggerInterface::class));
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument = null): void {
			$this->jobs[] = [$class, $argument];
		});
		$jobs->method('has')->willReturnCallback(fn (string $class, mixed $argument): bool => in_array([$class, $argument], $this->jobs, true));
		$jobs->method('remove')->willReturnCallback(function (string $class, mixed $argument = null): void {
			$this->jobs = array_values(array_filter($this->jobs, static fn (array $job): bool => $job !== [$class, $argument]));
		});
		return new DuplicateRun($settings, $hashing, $jobs);
	}
}
