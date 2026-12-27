<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\UserRunRound;
use OCA\Honeycomb\Service\Support\UserRuns;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The round a cron job makes over the users' server runs (ADR 0129). */
final class UserRunRoundTest extends TestCase {
	use FakeActor;

	private FakeClock $clock;
	/** @var list<array{string, int}> the user and seconds of each step */
	private array $steps = [];
	/** @var list<?string> who Nextcloud took for the actor in each step */
	private array $actors = [];
	/** @var list<string> */
	private array $forgotten = [];
	/** @var list<int> the steps done before each tear-down of the file system */
	private array $tornDownAfter = [];

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
	}

	/**
	 * Runs whose users each work `$takes` seconds, or throw.
	 * @param list<string> $userIds
	 */
	private function runs(array $userIds, int $takes, string $throwsFor = ''): UserRuns {
		$runs = $this->createStub(UserRuns::class);
		$runs->method('users')->willReturn($userIds);
		$runs->method('step')->willReturnCallback(function (IUser $user, int $seconds) use ($takes, $throwsFor): array {
			$this->steps[] = [$user->getUID(), $seconds];
			$this->actors[] = $this->actor;
			$this->clock->now += $takes;
			if ($user->getUID() === $throwsFor) {
				throw new \RuntimeException('broken');
			}
			return [];
		});
		$runs->method('forget')->willReturnCallback(function (string $userId): void {
			$this->forgotten[] = $userId;
		});
		return $runs;
	}

	private function round(?LoggerInterface $logger = null): UserRunRound {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(function (string $uid): ?IUser {
			if ($uid === 'gone') {
				return null;
			}
			$user = $this->createStub(IUser::class);
			$user->method('getUID')->willReturn($uid);
			return $user;
		});
		$setup = $this->createStub(ISetupManager::class);
		$setup->method('tearDown')->willReturnCallback(function (): void {
			$this->tornDownAfter[] = count($this->steps);
		});
		return new UserRunRound($time, $users, $this->actingUser(), $setup, $logger ?? $this->createStub(LoggerInterface::class));
	}

	// spec: XMP-009.27
	public function testEachUserGetsAnEqualShareOfTheTimeLeft(): void {
		$this->round()->make($this->runs(['anna', 'bert', 'carl'], 80), 'test run');

		$this->assertSame([['anna', 80], ['bert', 80], ['carl', 80]], $this->steps);
	}

	public function testTheFileSystemIsTornDownBeforeEachUsersStep(): void {
		$this->round()->make($this->runs(['anna', 'bert'], 1), 'test run');

		$this->assertSame([0, 1], $this->tornDownAfter);
	}

	public function testEachStepRunsInItsUsersNameAndNobodyIsNamedAfterAlsoWhenTheLastThrows(): void {
		$this->round()->make($this->runs(['anna', 'bert'], 1, 'bert'), 'test run');

		$this->assertSame(['anna', 'bert'], $this->actors);
		$this->assertNull($this->actor);
	}

	public function testAUserWithoutARunIsNoError(): void {
		$runs = $this->createStub(UserRuns::class);
		$runs->method('users')->willReturn(['anna']);
		$runs->method('step')->willReturn(null);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('error');

		$this->round($logger)->make($runs, 'test run');
	}

	public function testTheRoundEndsWhenItsTimeIsUsedUp(): void {
		$this->round()->make($this->runs(['anna', 'bert'], UserRunRound::BUDGET_SECONDS), 'test run');

		$this->assertSame(['anna'], array_column($this->steps, 0));
	}

	public function testARunThatThrowsIsLoggedAndTheNextUserStillGetsATurn(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A test run could not go on', $this->callback(static fn (array $context): bool => $context['user'] === 'anna'));

		$this->round($logger)->make($this->runs(['anna', 'bert'], 1, 'anna'), 'test run');

		$this->assertSame(['anna', 'bert'], array_column($this->steps, 0));
	}

	public function testTheRunOfAUserThatIsGoneIsForgottenWithAWarning(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Forgot the orphan run of a user that does not exist', ['user' => 'gone']);

		$this->round($logger)->make($this->runs(['gone', 'bert'], 1), 'orphan run');

		$this->assertSame(['gone'], $this->forgotten);
		$this->assertSame(['bert'], array_column($this->steps, 0));
	}

	// spec: XMP-009.27
	public function testEveryUserGetsAnEqualShareOfWhatIsLeft(): void {
		$this->assertSame(80, UserRunRound::sliceSeconds(240, 3));
		$this->assertSame(120, UserRunRound::sliceSeconds(240, 2));
		$this->assertSame(240, UserRunRound::sliceSeconds(240, 1));
	}

	// spec: XMP-009.27
	public function testAShareIsNeverBelowOneSecond(): void {
		$this->assertSame(1, UserRunRound::sliceSeconds(2, 5));
	}
}
