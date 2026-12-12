<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\ComputeVisualHashes;
use OCA\Honeycomb\BackgroundJob\QueueHashRuns;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Config\IUserConfig;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;

final class QueueHashRunsTest extends TestCase {
	/** @var list<mixed> */
	private array $queued = [];

	/** @param array<string, list<string>> $rootsByUser */
	private function runJob(array $rootsByUser, bool $alicePhotosQueued = false): void {
		$users = $this->createStub(IUserManager::class);
		$users->method('callForSeenUsers')->willReturnCallback(function (\Closure $callback) use ($rootsByUser): void {
			foreach (array_keys($rootsByUser) as $userId) {
				$user = $this->createStub(IUser::class);
				$user->method('getUID')->willReturn($userId);
				$callback($user);
			}
		});
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $userId, string $app, string $key): string => $key === 'library_roots' ? json_encode($rootsByUser[$userId], JSON_THROW_ON_ERROR) : '');
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('has')->willReturnCallback(static fn (string $class, mixed $argument): bool => $alicePhotosQueued && $class === ComputeVisualHashes::class && $argument === ['userId' => 'alice', 'path' => '/Photos']);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->assertSame(ComputeVisualHashes::class, $class);
			$this->queued[] = $argument;
		});
		$job = new QueueHashRuns($this->createStub(ITimeFactory::class), $users, new SettingsService($config), $jobs);
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}

	// spec: SERIES-011.8
	public function testQueuesARunForEachRootOfEachUserNotQueuedYet(): void {
		$this->runJob(['alice' => ['/Photos', '/Family'], 'bob' => ['/Pictures'], 'carol' => []], alicePhotosQueued: true);

		$this->assertSame([['userId' => 'alice', 'path' => '/Family'], ['userId' => 'bob', 'path' => '/Pictures']], $this->queued);
	}
}
