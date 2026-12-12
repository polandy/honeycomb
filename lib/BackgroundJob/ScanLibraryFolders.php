<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Folder\LibraryFolderService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Summarises the stale folders below one library root of a user, a bounded run at a time (FOLDERS-005.27, ADR 0049); a complete root queues its hashing (ADR 0097). */
final class ScanLibraryFolders extends QueuedJob {
	/** Batches of `LibraryFolderService::SCAN_BATCH` one run takes, so a run stays short. */
	private const int BATCHES = 10;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private IUserManager $users,
		private LibraryFolderService $library,
		private IJobList $jobs,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
	}

	/** @param mixed $argument `['userId' => string, 'root' => string]`, as `QueueLibraryScans` queues it */
	#[\Override]
	protected function run($argument): void {
		$userId = is_array($argument) ? ($argument['userId'] ?? null) : null;
		$root = is_array($argument) ? ($argument['root'] ?? null) : null;
		if (!is_string($userId) || !is_string($root)) {
			$this->logger->warning('Library scan job without a user and a root', ['argument' => $argument]);
			return;
		}
		$user = $this->users->get($userId);
		if ($user === null) {
			$this->logger->warning('Library scan job for a user that does not exist', ['userId' => $userId]);
			return;
		}
		try {
			for ($batch = 0; $batch < self::BATCHES; $batch++) {
				$scanning = $this->library->scan($user, $root)['scanning'];
				if ($scanning['done'] >= $scanning['total']) {
					$this->queueHashing($userId, $root);
					return;
				}
			}
		} catch (InvalidRequestException|FolderNotReadableException $e) {
			$this->logger->warning('Library scan job for a root that cannot be scanned', ['userId' => $userId, 'root' => $root, 'exception' => $e]);
			return;
		}
		$this->jobs->add(self::class, $argument);
	}

	/** Queues the hashing of the scanned root once (DUPLICATES-001.1). */
	private function queueHashing(string $userId, string $root): void {
		$job = ['userId' => $userId, 'root' => $root];
		if (!$this->jobs->has(HashLibraryFiles::class, $job)) {
			$this->jobs->add(HashLibraryFiles::class, $job);
		}
	}
}
