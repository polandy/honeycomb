<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Service\Copy\CopyRunner;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\Files\ISetupManager;
use Psr\Log\LoggerInterface;

/** Runs one copy job for a time budget; queues itself again first, so a runner that dies leaves it queued (MOVE-006.5, .18, ADR 0112). */
final class CopyPhotos extends QueuedJob {
	/** The seconds one run copies, so other jobs get their turn. */
	public const int BUDGET_SECONDS = 240;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private CopyRunner $runner,
		private IJobList $jobs,
		private ISetupManager $fileSystem,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
	}

	/** @return array{jobId: int} the argument the job of copy job `$id` is queued with */
	public static function argument(int $id): array {
		return ['jobId' => $id];
	}

	/** @param mixed $argument as `argument()` gives it */
	#[\Override]
	protected function run($argument): void {
		$id = is_array($argument) ? ($argument['jobId'] ?? null) : null;
		if (!is_int($id)) {
			$this->logger->warning('Copy job without a job id', ['argument' => $argument]);
			return;
		}
		if (!$this->runner->isOpen($id)) {
			return;
		}
		$this->jobs->add(self::class, self::argument($id));
		// Else an earlier user's root stays and Nextcloud deletes this user's files for good (ADR 0108).
		$this->fileSystem->tearDown();
		$this->runner->run($id, self::BUDGET_SECONDS);
		if (!$this->runner->isOpen($id)) {
			$this->jobs->remove(self::class, self::argument($id));
		}
	}
}
