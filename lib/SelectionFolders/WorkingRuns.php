<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;
use OCA\Honeycomb\Domain\Store\RejectsTrashRuns;
use OCA\Honeycomb\Domain\Store\UserJobs;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Lock\ILockingProvider;

/** The scan from its start on, the tag run while a worker holds it, the copy and trash runs not ended yet, and the similarity run that holds its lock (SELFOLDERS-002.31). */
final readonly class WorkingRuns implements UserWork {
	/** How long after its last chunk an unfinished scan still counts as working; a page left alone stops counting. */
	public const int SCAN_IDLE_SECONDS = 60;
	/** The newest copy jobs looked at; an older one has ended. */
	private const int COPY_JOBS = 10;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $scans,
		private CopyJobStore $copies,
		private RejectsTrashRuns $rejects,
		private OrphanedTrashJobs $orphans,
		private ILockingProvider $locks,
		private ITimeFactory $time,
		private ServerRuns $runs,
	) {
	}

	#[\Override]
	public function isWorking(string $userId): bool {
		return $this->locks->isLocked(ScanStart::lockKey($userId), ILockingProvider::LOCK_SHARED)
			|| $this->scans($userId)
			|| $this->runs->isHeld($userId, TagRuns::KIND)
			|| array_filter($this->copies->jobs($userId, self::COPY_JOBS), static fn (CopyJob $job): bool => $job->state->isOpen()) !== []
			|| self::isOpen($this->rejects, $userId)
			|| self::isOpen($this->orphans, $userId)
			|| $this->locks->isLocked(ServerHashRun::lockKey($userId), ILockingProvider::LOCK_EXCLUSIVE);
	}

	private function scans(string $userId): bool {
		$since = $this->time->getTime() - self::SCAN_IDLE_SECONDS;
		return array_filter($this->scans->folders($userId), static fn (FolderRow $folder): bool => !$folder->stopped && $folder->pass !== FolderRow::DONE && ($folder->workedAt ?? 0) >= $since) !== [];
	}

	/** Whether the stored run has no end yet. */
	private static function isOpen(UserJobs $jobs, string $userId): bool {
		$job = $jobs->load($userId);
		return $job !== null && ($job['end'] ?? null) === null;
	}
}
