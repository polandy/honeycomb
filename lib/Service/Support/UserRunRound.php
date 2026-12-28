<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\ISetupManager;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** The round a cron job makes over the users' server runs of one kind, so a run ends with no page open (ADR 0133). */
final readonly class UserRunRound {
	/** The seconds one round works, for all users together, so other jobs get their turn. */
	public const int BUDGET_SECONDS = 240;
	private const string VOWELS = 'aeiou';

	public function __construct(
		private ITimeFactory $clock,
		private IUserManager $users,
		private ActingUser $actingUser,
		private ISetupManager $fileSystem,
		private LoggerInterface $logger,
	) {
	}

	/** An equal share of the `$left` seconds for each of the `$usersLeft` users still to go, so an early run cannot use the whole budget (DELETE-005.49). */
	public static function sliceSeconds(int $left, int $usersLeft): int {
		return max(1, intdiv($left, max(1, $usersLeft)));
	}

	/** Goes on with every user's run; `$name` is what the log calls one, such as `delete-rejected run`. */
	public function make(UserRuns $runs, string $name): void {
		$deadline = $this->clock->getTime() + self::BUDGET_SECONDS;
		$userIds = $runs->users();
		foreach ($userIds as $index => $userId) {
			$left = $deadline - $this->clock->getTime();
			if ($left <= 0) {
				return;
			}
			$user = $this->users->get($userId);
			if ($user === null) {
				$this->logger->warning("Forgot the $name of a user that does not exist", ['user' => $userId]);
				$runs->forget($userId);
				continue;
			}
			try {
				// Else the first user's root stays and Nextcloud deletes the next user's files for good (ADR 0108).
				$this->fileSystem->tearDown();
				$this->actingUser->run($userId, static fn (): ?array => $runs->step($user, self::sliceSeconds($left, count($userIds) - $index)));
			} catch (\Throwable $e) {
				// One user's run must not hold up the others'; the next round tries again.
				$article = str_contains(self::VOWELS, $name[0] ?? '') ? 'An' : 'A';
				$this->logger->error("$article $name could not go on", ['user' => $userId, 'exception' => $e]);
			}
		}
	}
}
