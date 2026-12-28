<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\Service\Support\UserRunRound;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\IUser;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Reads the photos a selection-folder scan needs ahead at each cron run, the user waiting longest first (SELFOLDERS-002.31, ADR 0131). */
final class ReadSelectionFoldersAhead extends TimedJob {
	/** At most one run a minute; system cron runs every five. */
	private const int INTERVAL_SECONDS = 60;
	/** The seconds one run reads, for all users together, so other jobs get their turn. */
	public const int BUDGET_SECONDS = 120;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		private ITimeFactory $clock,
		private ReadAhead $ahead,
		private IUserManager $users,
		private LoggerInterface $logger,
	) {
		parent::__construct($clock);
		$this->setInterval(self::INTERVAL_SECONDS);
		$this->setAllowParallelRuns(false);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$deadline = $this->clock->getTime() + self::BUDGET_SECONDS;
		$due = [];
		$this->users->callForSeenUsers(function (IUser $user) use (&$due): void {
			$since = $this->ahead->dueSince($user->getUID());
			if ($since !== null) {
				$due[] = [$since, $user];
			}
		});
		usort($due, static fn (array $a, array $b): int => $a[0] <=> $b[0]);
		foreach ($due as $index => [, $user]) {
			$left = $deadline - $this->clock->getTime();
			if ($left <= 0) {
				return;
			}
			try {
				$this->ahead->run($user, UserRunRound::sliceSeconds($left, count($due) - $index));
			} catch (\Throwable $e) {
				// One user's library must not hold up the others'; the next run tries again.
				$this->logger->error('The reading ahead for the selection folders could not go on', ['user' => $user->getUID(), 'exception' => $e]);
			}
		}
	}
}
