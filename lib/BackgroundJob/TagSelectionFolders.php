<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\Service\Support\ActingUser;
use OCA\Honeycomb\Service\Support\UserRunRound;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Files\ISetupManager;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Goes on with every user's tag run of the selection folders at each cron run, so the tags are written with no page open (SELFOLDERS-004.17, ADR 0134). */
final class TagSelectionFolders extends TimedJob {
	/** At most one run a minute; system cron runs every five. */
	private const int INTERVAL_SECONDS = 60;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		private ITimeFactory $clock,
		private TagRuns $runs,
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
		(new UserRunRound($this->clock, $this->users, $this->actingUser, $this->fileSystem, $this->logger))->make($this->runs, 'selection-folders tag run');
	}
}
