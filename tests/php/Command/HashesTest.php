<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\Hashes;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashRunStates;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\Hash\TickingHashSource;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class HashesTest extends TestCase {
	use FakeFiles;
	use FakeUserConfigValues;

	private FakeLockingProvider $locks;
	private FakeVisualHashStore $store;
	private int $now = 1_000;
	/** @var list<string> the folders listed, as `FakeFiles::treeOf` records them */
	private array $listed = [];

	#[\Override]
	protected function setUp(): void {
		$this->locks = new FakeLockingProvider();
		$this->store = new FakeVisualHashStore();
	}

	private function tester(int $photos): CommandTester {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$pixels = new TickingHashSource(function (): void {
			$this->now += 20;
		});
		$tree = $this->treeOf(array_map(fn (int $id): File => $this->file($id, sprintf('/Photos/IMG_%04d.JPG', $id)), range(1, $photos)));
		$service = new ServerHashRun(new UserFolderResolver($this->rootWith(['/Photos' => $tree])), $this->store, new FakeHashFailureStore(), $pixels, new HashRunStates($this->userConfig()), $this->locks, $time, new NullLogger(), 2);
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $userId): ?\OCP\IUser => $userId === 'alice' ? $this->user() : null);
		return new CommandTester(new Hashes($users, $service));
	}

	// spec: SERIES-011.12
	public function testRunsThePassToTheEndAndPrintsTheCounts(): void {
		$tester = $this->tester(5);

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', 'path' => '/Photos']));

		$this->assertCount(5, $this->store->rows);
		$this->assertSame("/Photos: 4 hashed, 0 failed of 4 found so far\n/Photos: done, 5 hashed, 0 failed of 5 found\n", $tester->getDisplay());
	}

	// spec: SERIES-011.12
	public function testRefusesWhileAnotherRunOfTheUserHoldsTheLock(): void {
		$this->locks->held[ServerHashRun::lockKey('alice')] = 2;
		$tester = $this->tester(2);

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice', 'path' => '/Photos']));

		$this->assertSame([], $this->store->rows);
		$this->assertSame("Another hash run of alice is going; try again once it ended.\n", $tester->getDisplay());
	}

	// spec: SERIES-011.12
	public function testAFolderThatCannotBeWalkedFails(): void {
		$tester = $this->tester(1);

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice', 'path' => '/Gone']));

		$this->assertSame("/Gone: failed, folder-not-found\n", $tester->getDisplay());
	}

	public function testAnUnknownUserFails(): void {
		$tester = $this->tester(1);

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'bob', 'path' => '/Photos']));

		$this->assertSame("Unknown user: bob\n", $tester->getDisplay());
	}
}
