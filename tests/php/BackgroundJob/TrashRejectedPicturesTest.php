<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\TrashRejectedPictures;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCA\Honeycomb\Tests\Service\Trash\RejectsRunFixture;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TrashRejectedPicturesTest extends TestCase {
	use FakeActor;
	use RejectsRunFixture;

	#[\Override]
	protected function setUp(): void {
		$this->setUpRun();
	}

	private function cron(?LoggerInterface $logger = null): TrashRejectedPictures {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): ?IUser => $uid === 'alice' ? $this->user() : null);
		return new TrashRejectedPictures($this->runTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $logger ?? $this->createStub(LoggerInterface::class));
	}

	private function runCron(TrashRejectedPictures $cron): void {
		(new \ReflectionMethod($cron, 'run'))->invoke($cron, null);
	}

	// spec: DELETE-005.44
	public function testACronRunFinishesARunWithNoPageOpen(): void {
		$this->rejectedFiles(...range(1, 12));
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));

		$this->runCron($this->cron());

		$this->assertSame(range(1, 12), $this->trashed);
		$this->assertSame('done', $this->job()->status($this->user(), 0, false)['run']['state'] ?? null);
	}

	// spec: DELETE-005.44
	public function testTheRunOfAUserThatNoLongerExistsIsForgotten(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), self::pictures(1));
		$this->runs->stored['bob'] = $this->runs->stored['alice'];
		unset($this->runs->stored['alice']);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Forgot the delete-rejected run of a user that does not exist', ['user' => 'bob']);

		$this->runCron($this->cron($logger));

		$this->assertSame([], $this->runs->stored);
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-005.56
	public function testTheFileSystemIsTornDownBeforeEachUsersRun(): void {
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(1, 2));
		$this->runs->stored['bob'] = $this->runs->stored['alice'];
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): IUser => $uid === 'alice' ? $this->user() : $bob);
		$trashedBefore = [];
		$setup = $this->createStub(ISetupManager::class);
		$setup->method('tearDown')->willReturnCallback(function () use (&$trashedBefore): void {
			$trashedBefore[] = $this->trashed;
		});

		$this->runCron(new TrashRejectedPictures($this->runTime(), $this->job(), $users, $this->actingUser(), $setup, $this->createStub(LoggerInterface::class)));

		$this->assertSame([[], [1, 2]], $trashedBefore);
	}

	// spec: DELETE-005.47
	public function testARunThatCannotGoOnIsLoggedAndTheCronRunEnds(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), self::pictures(1));
		$this->runLocks->held[RejectsTrashJob::lockKey('alice')] = true;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A delete-rejected run could not go on', $this->callback(static fn (array $context): bool => $context['user'] === 'alice'));

		$this->runCron($this->cron($logger));

		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-005.49
	public function testALongRunLeavesTheSecondHalfOfTheBudgetToTheNextUser(): void {
		foreach (range(1, 12) as $id) {
			$this->nodes[$id] = $this->file($id, "IMG_$id.JPG", seconds: 13);
			$this->flags()->rows[$id] = new FileFlag($id, Flag::Rejected, false, 100);
		}
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));
		$this->runs->stored['bob'] = $this->runs->stored['alice'];
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): IUser => $uid === 'alice' ? $this->user() : $bob);
		$cron = new TrashRejectedPictures($this->runTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $this->createStub(LoggerInterface::class));

		$this->runCron($cron);

		// Alice's chunk of 10 takes 130 s, past her 120 s share of 240 s for two users; alone she would go on to the last two.
		$this->assertSame(range(1, 10), $this->trashed);
	}

	// spec: DELETE-005.57
	public function testEachUsersFilesAreTrashedInThatUsersNameAndNobodyIsNamedAfter(): void {
		$this->bobSharesFiles = true;
		$this->rejectedFiles(1, 2);
		$this->job()->start($this->user(), self::pictures(2));
		$this->runs->stored['bob'] = $this->runs->stored['alice'];
		unset($this->runs->stored['alice']);
		$this->job()->start($this->user(), self::pictures(1));
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $uid): IUser => $uid === 'alice' ? $this->user() : $bob);
		$actors = [];
		$this->whileDeleting = function (int $id) use (&$actors): void {
			$actors[$id] = $this->actor;
		};

		$this->runCron(new TrashRejectedPictures($this->runTime(), $this->job(), $users, $this->actingUser(), $this->createStub(ISetupManager::class), $this->createStub(LoggerInterface::class)));

		ksort($actors);
		$this->assertSame([1 => 'alice', 2 => 'bob'], $actors);
		$this->assertNull($this->actor);
	}

	// spec: DELETE-005.57
	public function testNobodyStaysNamedAfterAStepThatThrows(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), self::pictures(1));
		$this->runLocks->held[RejectsTrashJob::lockKey('alice')] = true;
		$logger = $this->createMock(LoggerInterface::class);
		$seen = 'unset';
		$logger->expects($this->once())->method('error')->willReturnCallback(function () use (&$seen): void {
			$seen = $this->actor;
		});

		$this->runCron($this->cron($logger));

		$this->assertNull($seen);
		$this->assertNull($this->actor);
	}

	// spec: DELETE-005.49
	public function testEveryUserGetsAnEqualShareOfWhatIsLeft(): void {
		$this->assertSame(80, TrashRejectedPictures::sliceSeconds(240, 3));
		$this->assertSame(120, TrashRejectedPictures::sliceSeconds(240, 2));
		$this->assertSame(240, TrashRejectedPictures::sliceSeconds(240, 1));
	}

	// spec: DELETE-005.49
	public function testAShareIsNeverBelowOneSecond(): void {
		$this->assertSame(1, TrashRejectedPictures::sliceSeconds(2, 5));
	}
}
