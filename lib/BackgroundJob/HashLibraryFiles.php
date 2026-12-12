<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Hash\LibraryHashing;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Hashes the photo files of one library root of a user for finding duplicates, a bounded run at a time (DUPLICATES-001, ADR 0097). */
final class HashLibraryFiles extends QueuedJob {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private IUserManager $users,
		private LibraryHashing $hashing,
		private IJobList $jobs,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
	}

	/** @param mixed $argument `['userId' => string, 'root' => string]`, as `ScanLibraryFolders` queues it */
	#[\Override]
	protected function run($argument): void {
		$userId = is_array($argument) ? ($argument['userId'] ?? null) : null;
		$root = is_array($argument) ? ($argument['root'] ?? null) : null;
		if (!is_string($userId) || !is_string($root)) {
			$this->logger->warning('Library hashing job without a user and a root', ['argument' => $argument]);
			return;
		}
		$user = $this->users->get($userId);
		if ($user === null) {
			$this->logger->warning('Library hashing job for a user that does not exist', ['userId' => $userId]);
			return;
		}
		try {
			$more = $this->hashing->run($user, $root);
		} catch (InvalidRequestException|FolderNotReadableException $e) {
			$this->logger->warning('Library hashing job for a root that cannot be hashed', ['userId' => $userId, 'root' => $root, 'exception' => $e]);
			return;
		}
		if ($more) {
			$this->jobs->add(self::class, $argument);
		}
	}
}
