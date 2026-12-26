<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\ComputeVisualHashes;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashRunStates;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Service\Lifecycle\BackgroundJobName;
use OCA\Honeycomb\Service\Lifecycle\JobRuns;
use OCA\Honeycomb\Tests\Service\AppConfigStub;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\Hash\TickingHashSource;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Files\File;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ComputeVisualHashesTest extends TestCase {
	use AppConfigStub;
	use FakeFiles;
	use FakeUserConfigValues;

	private const array ARGUMENT = ['userId' => 'alice', 'path' => '/Photos'];

	private FakeLockingProvider $locks;
	private HashRunStates $states;
	private JobRuns $runs;
	private int $now = 1_000;
	/** @var list<mixed> the arguments of the jobs queued */
	private array $queued = [];
	/** @var list<string> the warnings logged */
	private array $warnings = [];
	/** @var list<string> the folders listed, as `FakeFiles::treeOf` records them */
	private array $listed = [];

	#[\Override]
	protected function setUp(): void {
		$this->locks = new FakeLockingProvider();
		$this->states = new HashRunStates($this->userConfig());
	}

	private function runJob(int $photos, mixed $argument = self::ARGUMENT, ?\Closure $tick = null): TickingHashSource {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$pixels = new TickingHashSource($tick ?? function (): void {
			$this->now += 20;
		});
		$tree = $this->treeOf(array_map(fn (int $id): File => $this->file($id, sprintf('/Photos/IMG_%04d.JPG', $id)), range(1, $photos)));
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message): void {
			$this->warnings[] = $message;
		});
		$service = new ServerHashRun(new UserFolderResolver($this->rootWith(['/Photos' => $tree])), new FakeVisualHashStore(), new FakeHashFailureStore(), $pixels, $this->states, $this->locks, $time, $logger, 2);
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $userId): ?\OCP\IUser => $userId === 'alice' ? $this->user() : null);
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->assertSame(ComputeVisualHashes::class, $class);
			$this->queued[] = $argument;
		});
		$this->runs = new JobRuns($this->appConfigStub(), $time);
		$job = new ComputeVisualHashes($time, $users, $service, $jobs, $logger, $this->runs);
		(new \ReflectionMethod($job, 'run'))->invoke($job, $argument);
		return $pixels;
	}

	// spec: SERIES-011.9
	public function testQueuesItselfAgainWhileTheRunIsStillRunning(): void {
		$pixels = $this->runJob(10);

		$this->assertSame([1, 2, 3, 4], $pixels->loaded);
		$this->assertSame([self::ARGUMENT], $this->queued);
		$this->assertSame(HashRunStatus::Running, $this->states->get('alice', '/Photos')?->status);
		$this->assertSame(1_080, $this->runs->status(BackgroundJobName::Hashes)->lastRun);
	}

	// spec: SERIES-011.9
	public function testQueuesNothingOnceTheRunIsDone(): void {
		$pixels = $this->runJob(3);

		$this->assertSame([1, 2, 3], $pixels->loaded);
		$this->assertSame([], $this->queued);
		$this->assertSame(HashRunStatus::Done, $this->states->get('alice', '/Photos')?->status);
		$this->assertFalse($this->runs->status(BackgroundJobName::Hashes)->failed);
	}

	// spec: SERIES-011.5
	public function testQueuesItselfAgainWhenAnotherRunHoldsTheLock(): void {
		$this->locks->held[ServerHashRun::lockKey('alice')] = 2;

		$pixels = $this->runJob(3);

		$this->assertSame([], $pixels->loaded);
		$this->assertSame([self::ARGUMENT], $this->queued);
	}

	// spec: SERIES-011.9
	public function testRecordsAFailedRunAndRethrows(): void {
		try {
			$this->runJob(3, tick: static function (): void {
				throw new \Error('Out of memory');
			});
			$this->fail('The job should rethrow');
		} catch (\Error $e) {
			$this->assertSame('Out of memory', $e->getMessage());
		}

		$this->assertSame([], $this->queued);
		$status = $this->runs->status(BackgroundJobName::Hashes);
		$this->assertSame([true, \Error::class], [$status->failed, $status->lastError]);
	}

	// spec: SERIES-011.9
	public function testLogsAndEndsForAUserThatDoesNotExist(): void {
		$pixels = $this->runJob(3, ['userId' => 'bob', 'path' => '/Photos']);

		$this->assertSame([], $pixels->loaded);
		$this->assertSame([], $this->queued);
		$this->assertSame(['Hash run job for a user that does not exist'], $this->warnings);
	}

	public function testLogsAndEndsWithoutAUserAndAPath(): void {
		$pixels = $this->runJob(3, ['userId' => 'alice']);

		$this->assertSame([], $pixels->loaded);
		$this->assertSame(['Hash run job without a user and a path'], $this->warnings);
	}
}
