<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Service\Support\ActingUser;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Files\ISetupManager;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Goes on with every user's orphaned-sidecar trash job at each cron run, so a job ends with no page open (XMP-009.27, ADR 0099). */
final class TrashOrphanedSidecars extends TimedJob {
	/** At most one run a minute; system cron runs every five. */
	private const int INTERVAL_SECONDS = 60;
	/** The seconds one run moves sidecars, for all users together, so other jobs get their turn. */
	public const int BUDGET_SECONDS = 240;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		private ITimeFactory $clock,
		private OrphanedSidecarJob $jobs,
		private IUserManager $users,
		private ActingUser $actingUser,
		private ISetupManager $fileSystem,
		private LoggerInterface $logger,
	) {
		parent::__construct($clock);
		$this->setInterval(self::INTERVAL_SECONDS);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$deadline = $this->clock->getTime() + self::BUDGET_SECONDS;
		foreach ($this->jobs->users() as $userId) {
			$left = $deadline - $this->clock->getTime();
			if ($left <= 0) {
				return;
			}
			$user = $this->users->get($userId);
			if ($user === null) {
				$this->logger->warning('Forgot the orphaned-sidecar trash job of a user that does not exist', ['user' => $userId]);
				$this->jobs->forget($userId);
				continue;
			}
			try {
				// Else the first user's root stays and Nextcloud deletes the next user's files for good (ADR 0108).
				$this->fileSystem->tearDown();
				$this->actingUser->run($userId, fn (): array => $this->jobs->step($user, $left));
			} catch (\Throwable $e) {
				// One user's job must not hold up the others'; the next run tries again.
				$this->logger->error('An orphaned-sidecar trash job could not go on', ['user' => $userId, 'exception' => $e]);
			}
		}
	}
}
