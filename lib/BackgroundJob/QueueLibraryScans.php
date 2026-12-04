<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\TimedJob;
use OCP\IUser;
use OCP\IUserManager;

/** Queues a folder scan for each library root of each user, once an hour, so the summaries stay fresh without an open tab (FOLDERS-005.26, ADR 0049). */
final class QueueLibraryScans extends TimedJob {
	private const int HOUR = 3_600;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private IUserManager $users,
		private SettingsService $settings,
		private IJobList $jobs,
	) {
		parent::__construct($time);
		$this->setInterval(self::HOUR);
		$this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$this->users->callForSeenUsers(function (IUser $user): void {
			/** @var mixed $roots */
			$roots = $this->settings->get($user)->libraryRoots ?? [];
			/** @var mixed $root */
			foreach (is_array($roots) ? $roots : [] as $root) {
				$job = ['userId' => $user->getUID(), 'root' => $root];
				if (is_string($root) && !$this->jobs->has(ScanLibraryFolders::class, $job)) {
					$this->jobs->add(ScanLibraryFolders::class, $job);
				}
			}
		});
	}
}
