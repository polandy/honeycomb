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

/** Queues a server hash run for each library root of each user, once an hour, so hashes need no open tab (SERIES-011.8, ADR 0098). */
final class QueueHashRuns extends TimedJob {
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
				if (!is_string($root)) {
					continue;
				}
				$job = ComputeVisualHashes::argument($user->getUID(), '/' . trim($root, '/'));
				if (!$this->jobs->has(ComputeVisualHashes::class, $job)) {
					$this->jobs->add(ComputeVisualHashes::class, $job);
				}
			}
		});
	}
}
