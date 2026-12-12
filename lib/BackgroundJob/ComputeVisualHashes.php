<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Service\Lifecycle\BackgroundJobName;
use OCA\Honeycomb\Service\Lifecycle\JobRuns;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Runs the server hash run of one folder of a user for one time budget and queues itself while it goes on (SERIES-011.9, ADR 0098). */
final class ComputeVisualHashes extends QueuedJob {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private IUserManager $users,
		private ServerHashRun $run,
		private IJobList $jobs,
		private LoggerInterface $logger,
		private JobRuns $runs,
	) {
		parent::__construct($time);
	}

	/**
	 * The argument of the run of `$path`; the same for every queue, so a queued run is found by it.
	 * @return array{userId: string, path: string}
	 */
	public static function argument(string $userId, string $path): array {
		return ['userId' => $userId, 'path' => $path];
	}

	/** @param mixed $argument as `argument()` gives it */
	#[\Override]
	protected function run($argument): void {
		$userId = is_array($argument) ? ($argument['userId'] ?? null) : null;
		$path = is_array($argument) ? ($argument['path'] ?? null) : null;
		if (!is_string($userId) || !is_string($path)) {
			$this->logger->warning('Hash run job without a user and a path', ['argument' => $argument]);
			return;
		}
		$user = $this->users->get($userId);
		if ($user === null) {
			$this->logger->warning('Hash run job for a user that does not exist', ['userId' => $userId]);
			return;
		}
		try {
			$state = $this->run->run($user, $path);
		} catch (\Throwable $e) {
			$this->runs->failed(BackgroundJobName::Hashes, $e);
			throw $e;
		}
		$this->runs->succeeded(BackgroundJobName::Hashes);
		if ($state === null || $state->status === HashRunStatus::Running) {
			$this->jobs->add(self::class, self::argument($userId, $path));
		}
	}
}
