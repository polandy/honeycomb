<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Service\Support\ActingUser;
use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Files\ISetupManager;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Goes on with every user's delete-rejected run at each cron run, so a run ends with no page open (DELETE-005.44, ADR 0108). */
final class TrashRejectedPictures extends TimedJob {
	/** At most one run a minute; system cron runs every five. */
	private const int INTERVAL_SECONDS = 60;
	/** The seconds one run moves pictures, for all users together, so other jobs get their turn. */
	public const int BUDGET_SECONDS = 240;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		private ITimeFactory $clock,
		private RejectsTrashJob $jobs,
		private IUserManager $users,
		private ActingUser $actingUser,
		private ISetupManager $fileSystem,
		private LoggerInterface $logger,
	) {
		parent::__construct($clock);
		$this->setInterval(self::INTERVAL_SECONDS);
	}

	/** An equal share of the `$left` seconds for each of the `$usersLeft` users still to go, so an early run cannot use the whole budget (DELETE-005.49). */
	public static function sliceSeconds(int $left, int $usersLeft): int {
		return max(1, intdiv($left, max(1, $usersLeft)));
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$deadline = $this->clock->getTime() + self::BUDGET_SECONDS;
		$userIds = $this->jobs->users();
		foreach ($userIds as $index => $userId) {
			$left = $deadline - $this->clock->getTime();
			if ($left <= 0) {
				return;
			}
			$user = $this->users->get($userId);
			if ($user === null) {
				$this->logger->warning('Forgot the delete-rejected run of a user that does not exist', ['user' => $userId]);
				$this->jobs->forget($userId);
				continue;
			}
			try {
				// Else the first user's root stays and Nextcloud deletes the next user's files for good (ADR 0108).
				$this->fileSystem->tearDown();
				$this->actingUser->run($userId, fn (): array => $this->jobs->step($user, self::sliceSeconds($left, count($userIds) - $index)));
			} catch (\Throwable $e) {
				// One user's run must not hold up the others'; the next run tries again.
				$this->logger->error('A delete-rejected run could not go on', ['user' => $userId, 'exception' => $e]);
			}
		}
	}
}
