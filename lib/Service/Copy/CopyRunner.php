<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\ActingUser;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Folder;
use OCP\IUser;
use OCP\IUserManager;

/** Works on one copy job for a time budget under its lease: copies or undoes photo after photo, and ends, stops or fails the job (MOVE-006, ADR 0112). */
final class CopyRunner {
	/** How long a worker holds a job without renewing; a dead worker's job goes on after it. */
	public const int LEASE_SECONDS = 300;
	/** Why a job failed when its target vanished or lost its create permission. */
	public const string TARGET_GONE = 'targetGone';
	/** The job's reason when its user's account is gone. */
	public const string USER_GONE = 'userGone';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private CopyJobStore $store,
		private IUserManager $users,
		private UserPhotos $photos,
		private PhotoCopier $copier,
		private CopyUndo $undo,
		private LibraryScope $library,
		private ITimeFactory $clock,
		private ActingUser $actingUser,
	) {
	}

	/** Whether the job still has work for the job runner. */
	public function isOpen(int $id): bool {
		return $this->store->job($id)?->state->isOpen() ?? false;
	}

	/** Works on the job for at most `$seconds`; returns at once when another worker holds it. */
	public function run(int $id, int $seconds): void {
		$now = $this->clock->getTime();
		$deadline = $now + $seconds;
		$job = $this->store->job($id);
		if ($job === null || !$job->state->isOpen() || !$this->store->takeLease($id, $now, $now + self::LEASE_SECONDS)) {
			return;
		}
		try {
			$user = $this->users->get($job->userId);
			if ($user === null) {
				$this->end($job, CopyJobState::Failed, self::USER_GONE);
				return;
			}
			$this->actingUser->run($job->userId, fn () => $this->work($user, $id, $deadline));
		} finally {
			$this->store->releaseLease($id);
		}
	}

	/** Photo after photo until the job ends or the time is up. */
	private function work(IUser $user, int $id, int $deadline): void {
		while ($this->step($user, $id) && $this->clock->getTime() < $deadline) {
			$this->store->renewLease($id, $this->clock->getTime() + self::LEASE_SECONDS);
		}
	}

	/** One photo of the job, or its end; whether there may be more. */
	private function step(IUser $user, int $id): bool {
		$job = $this->store->job($id);
		if ($job === null) {
			return false;
		}
		return match ($job->state) {
			CopyJobState::Running => $this->copyNext($user, $job),
			CopyJobState::Undoing => $this->undoNext($user, $job),
			CopyJobState::Stopping => $this->endWhole($job, $this->photos->userFolder($user), CopyJobState::Stopped),
			default => false,
		};
	}

	private function copyNext(IUser $user, CopyJob $job): bool {
		$next = $this->store->items($job->id, [CopyPhotoResult::Copying, CopyPhotoResult::Pending], 1);
		if ($next === []) {
			return $this->end($job, CopyJobState::Done);
		}
		$userFolder = $this->photos->userFolder($user);
		$target = CopyTarget::atTurn($userFolder, $job);
		if ($target === null) {
			return $this->endWhole($job, $userFolder, CopyJobState::Failed, self::TARGET_GONE);
		}
		$this->copier->copyPhoto($job, $userFolder, $target, $next[0], $this->library->contains($user, $job->target));
		return true;
	}

	private function undoNext(IUser $user, CopyJob $job): bool {
		$next = $this->store->items($job->id, [CopyPhotoResult::Copied], 1);
		if ($next === []) {
			$whole = $this->copier->removeHalfCopy($job, $this->photos->userFolder($user));
			return $this->end($job, $whole ? CopyJobState::Undone : CopyJobState::Stopped);
		}
		$this->undo->undo($job->userId, $this->photos->userFolder($user), $next[0]);
		return true;
	}

	/** Ends the job after removing a half copy (MOVE-006.42). */
	private function endWhole(CopyJob $job, Folder $userFolder, CopyJobState $state, ?string $reason = null): bool {
		$this->copier->removeHalfCopy($job, $userFolder);
		return $this->end($job, $state, $reason);
	}

	private function end(CopyJob $job, CopyJobState $state, ?string $reason = null): bool {
		$this->store->setState($job->id, $state, $reason, $this->clock->getTime(), [$job->state]);
		return false;
	}
}
