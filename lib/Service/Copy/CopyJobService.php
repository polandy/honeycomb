<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\BackgroundJob\CopyPhotos;
use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyPhoto;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\IUser;

/**
 * Starts, lists, stops and undoes the user's copy jobs; the job runner does the copying (MOVE-006, ADR 0112).
 * @psalm-type JobAnswer = array{id: int, state: string, reason: ?string, target: string, what: string, conflict: string, writeDecisions: bool, total: int, counts: array<string, int>, halfCopy: bool, photos: list<array{pictureId: int, result: string, files: list<array<string, mixed>>}>, createdAt: int, updatedAt: int}
 */
final class CopyJobService {
	/** How many of the user's newest jobs the list answers. */
	public const int LISTED_JOBS = 20;
	private const string TRASH_BIN_APP = 'files_trashbin';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private CopyPlanner $planner,
		private CopyJobStore $store,
		private IJobList $jobList,
		private ITimeFactory $clock,
		private OriginalsGuard $originals,
		private IAppManager $apps,
		private PhotoCopier $copier,
	) {
	}

	/**
	 * Checks the target and the quota, stores the job and queues it for the job runner (MOVE-006.3–.5).
	 * @return JobAnswer
	 * @throws \OCA\Honeycomb\Domain\InvalidRequestException for a malformed request
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotFoundException|\OCA\Honeycomb\Service\Files\FolderNotReadableException for a missing or unreadable target
	 * @throws FolderNotWritableException for a target the user may not create in
	 * @throws QuotaExceededException when the files do not fit the target's free space
	 * @throws TrashBinDisabledException|\OCA\Honeycomb\Service\Safety\OriginalsProtectedException for a replace the trash bin or the admin refuses
	 */
	public function start(IUser $user, mixed $target, mixed $what, mixed $conflict, mixed $writeDecisions, mixed $permanent, mixed $pictures): array {
		$request = CopyRequest::start($target, $what, $conflict, $writeDecisions, $permanent, $pictures);
		if ($request->conflict === CopyConflict::Replace) {
			$this->originals->refuse();
			$this->requireTrashBin($user);
		}
		$userFolder = $this->photos->userFolder($user);
		$folder = CopyTarget::resolve($userFolder, $request->target->absolute());
		if (!$folder->isCreatable()) {
			throw new FolderNotWritableException($request->target->absolute());
		}
		$free = CopyPlanner::freeBytes($folder);
		if ($free !== null && $this->planner->sources($userFolder, $folder, $request)['bytes'] > $free) {
			throw new QuotaExceededException($request->target->absolute());
		}
		$now = $this->clock->getTime();
		$job = new CopyJob(0, $user->getUID(), $request->target->absolute(), $folder->getId(), $request->mode, $request->conflict, $request->writeDecisions, $request->permanent, CopyJobState::Running, null, count($request->photos), $now, $now);
		$items = array_map(static fn (CopyPhoto $photo, int $position): CopyItem => new CopyItem(0, 0, $position, $photo->files, $request->writeDecisions ? $photo->xmp : null), $request->photos, array_keys($request->photos));
		$id = $this->store->create($job, $items);
		$this->jobList->add(CopyPhotos::class, CopyPhotos::argument($id));
		return $this->answer($this->job($user, $id));
	}

	/**
	 * The user's newest jobs, newest first, so a reopened page finds them (MOVE-006.20).
	 * @return list<JobAnswer>
	 */
	public function jobs(IUser $user): array {
		return array_map($this->answer(...), $this->store->jobs($user->getUID(), self::LISTED_JOBS));
	}

	/**
	 * One job of the user.
	 * @return JobAnswer
	 * @throws CopyJobNotFoundException for a job of another user or none
	 */
	public function status(IUser $user, int $id): array {
		return $this->answer($this->job($user, $id));
	}

	/**
	 * Stops the job after the photo in flight, at once when no worker holds it (MOVE-006.16).
	 * @return JobAnswer
	 * @throws CopyJobNotFoundException for a job of another user or none
	 */
	public function stop(IUser $user, int $id): array {
		$job = $this->job($user, $id);
		$now = $this->clock->getTime();
		if ($this->store->setState($id, CopyJobState::Stopping, null, $now, [CopyJobState::Running, CopyJobState::Undoing])
			&& $this->store->takeLease($id, $now, $now + CopyRunner::LEASE_SECONDS)) {
			try {
				$this->copier->removeHalfCopy($job, $this->photos->userFolder($user));
				$this->store->setState($id, CopyJobState::Stopped, null, $now, [CopyJobState::Stopping]);
			} finally {
				$this->store->releaseLease($id);
			}
		}
		return $this->answer($this->job($user, $id));
	}

	/**
	 * Sets an ended job to move its copies to the trash bin and queues it for the job runner (MOVE-006.17).
	 * @return JobAnswer
	 * @throws CopyJobNotFoundException for a job of another user or none
	 * @throws CopyJobRunningException for a job that has not ended
	 * @throws TrashBinDisabledException with the trash bin turned off
	 */
	public function undo(IUser $user, int $id): array {
		$job = $this->job($user, $id);
		$this->requireTrashBin($user);
		if (!$job->state->canUndo() || !$this->store->setState($id, CopyJobState::Undoing, null, $this->clock->getTime(), [CopyJobState::Done, CopyJobState::Stopped, CopyJobState::Failed])) {
			throw new CopyJobRunningException("copy job $id has not ended");
		}
		$this->jobList->add(CopyPhotos::class, CopyPhotos::argument($id));
		return $this->answer($this->job($user, $id));
	}

	private function job(IUser $user, int $id): CopyJob {
		$job = $this->store->job($id);
		if ($job === null || $job->userId !== $user->getUID()) {
			throw new CopyJobNotFoundException("copy job $id");
		}
		return $job;
	}

	private function requireTrashBin(IUser $user): void {
		if (!$this->apps->isEnabledForUser(self::TRASH_BIN_APP, $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
	}

	/** @return JobAnswer */
	private function answer(CopyJob $job): array {
		$counts = array_fill_keys(['pending', 'copied', 'skipped', 'failed', 'undone'], 0);
		$stored = $this->store->counts($job->id);
		foreach ($stored as $result => $count) {
			$key = $result === CopyPhotoResult::Copying->value ? CopyPhotoResult::Pending->value : $result;
			$counts[$key] = ($counts[$key] ?? 0) + $count;
		}
		$done = [CopyPhotoResult::Copied, CopyPhotoResult::Skipped, CopyPhotoResult::Failed, CopyPhotoResult::Undone];
		return [
			'id' => $job->id,
			'state' => $job->state->value,
			'reason' => $job->reason,
			'target' => $job->target,
			'what' => $job->mode->value,
			'conflict' => $job->conflict->value,
			'writeDecisions' => $job->writeDecisions,
			'total' => $job->total,
			'counts' => $counts,
			'halfCopy' => !$job->state->isOpen() && ($stored[CopyPhotoResult::Copying->value] ?? 0) > 0,
			'photos' => array_map(static fn (CopyItem $item): array => $item->answer(), $this->store->items($job->id, $done)),
			'createdAt' => $job->createdAt,
			'updatedAt' => $job->updatedAt,
		];
	}
}
