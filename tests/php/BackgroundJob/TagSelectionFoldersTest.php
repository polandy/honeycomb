<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\TagSelectionFolders;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\Tests\SelectionFolders\TagRunsFixture;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TagSelectionFoldersTest extends TestCase {
	use FakeActor;
	use TagRunsFixture;

	private const string TAG = 'Selektion/trip-a-2010';

	#[\Override]
	protected function setUp(): void {
		$this->setUpTagRuns('anna', 'bert', 'gone');
	}

	private function runCron(?LoggerInterface $logger = null): void {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): ?IUser => $uid === 'gone' ? null : $this->user($uid));
		$cron = new TagSelectionFolders($this->runTime(), $this->tagRuns(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $logger ?? $this->createStub(LoggerInterface::class));
		(new \ReflectionMethod($cron, 'run'))->invoke($cron, null);
	}

	// spec: SELFOLDERS-004.17
	public function testACronRunFinishesEveryUsersRunNoPageTouches(): void {
		$this->tagRuns()->start($this->user(), [100], self::targets(self::TAG, 1, 2, 3));
		$this->tagRuns()->start($this->user('bert'), [100], self::targets(self::TAG, 4));

		$this->runCron();

		$this->assertSame(['done', 'done'], [$this->tagState(), $this->tagState('bert')]);
		$this->assertSame([1, 2, 3, 4], $this->sidecars->writes);
		$this->assertSame([self::TAG], $this->sidecars->tags(3));
	}

	// spec: SELFOLDERS-004.17
	public function testACronRunLeavesAPausedRunAlone(): void {
		$runId = $this->tagRuns()->start($this->user(), [100], self::targets(self::TAG, 1))['runId'];
		$this->tagRuns()->ask($this->user(), $runId, RunState::Paused);

		$this->runCron();

		$this->assertSame('paused', $this->tagState());
		$this->assertSame([], $this->sidecars->writes);
	}

	// spec: SELFOLDERS-004.17
	public function testTheRunOfAUserThatIsGoneIsForgottenWithItsPhotos(): void {
		$this->tagRuns()->start($this->user('gone'), [100], self::targets(self::TAG, 1));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Forgot the selection-folders tag run of a user that does not exist', ['user' => 'gone']);

		$this->runCron($logger);

		$this->assertNull($this->runStore->load('gone', TagRuns::KIND));
		$this->assertSame([], $this->queue->runs);
		$this->assertSame([], $this->sidecars->writes);
	}
}
