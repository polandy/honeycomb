<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCA\Honeycomb\Service\Support\UserRuns;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/**
 * Runs the move of confirmed orphaned sidecars to the trash bin as a server job of the user: started by the page, run a slice at a time by the page or the cron job, one worker at a time (XMP-009.25–.30, ADR 0099).
 * @psalm-import-type View from OrphanedTrashJob
 */
final class OrphanedSidecarJob implements UserRuns {
	private const string LOCK_PREFIX = 'honeycomb/orphaned-trash-job/';
	/** Sidecars one trash call carries; the job is saved after each. */
	public const int CHUNK = 20;
	/** The most sidecars one job holds. */
	public const int MOST = 50_000;
	/** How long a worker holds the job after its last saved chunk or renewal; a worker that died lets it go after this (XMP-009.27). */
	public const int LEASE_SECONDS = WorkerLease::SECONDS;
	/** How old a lease gets before a worker in the middle of a chunk renews it. */
	private const int RENEW_AFTER_SECONDS = 60;

	public function __construct(
		private OrphanedTrashJobs $store,
		private OrphanedSidecarTrash $trash,
		private UserJobLock $lock,
		private ITimeFactory $time,
		private ISecureRandom $random,
		private IAppManager $appManager,
		private OriginalsGuard $originals,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Stores the confirmed sidecars below `$path` as the user's job and answers its status; an ended job is replaced.
	 * @param array<array-key, mixed> $sidecars
	 * @return array{job: ?View}
	 * @throws InvalidRequestException for a malformed list; nothing is stored
	 * @throws OriginalsProtectedException while the admin protects the originals
	 * @throws TrashBinDisabledException when deleting would not be restorable
	 * @throws OrphanedTrashJobRunningException while the user's job runs
	 */
	public function start(IUser $user, string $path, array $sidecars): array {
		$parsed = self::parse($sidecars);
		$this->originals->refuse();
		if (!$this->appManager->isEnabledForUser('files_trashbin', $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		return $this->locked($user->getUID(), function (string $userId) use ($path, $parsed): array {
			if ($this->load($userId)?->ended() === false) {
				throw new OrphanedTrashJobRunningException('An orphaned-sidecar trash job runs for the user');
			}
			$job = new OrphanedTrashJob($path, $parsed);
			$this->store->save($userId, $job->toArray());
			return ['job' => $job->view()];
		});
	}

	/**
	 * Adds a later part of a start to the user's job of `$path` (XMP-009.25).
	 * @param array<array-key, mixed> $sidecars
	 * @return array{job: View}
	 * @throws InvalidRequestException for a malformed list; nothing is stored
	 * @throws OrphanedTrashJobGoneException when the user has no job of that folder
	 * @throws OriginalsProtectedException while the admin protects the originals
	 */
	public function add(IUser $user, string $path, array $sidecars): array {
		$parsed = self::parse($sidecars);
		$this->originals->refuse();
		return $this->locked($user->getUID(), function (string $userId) use ($path, $parsed): array {
			$job = $this->load($userId);
			if ($job === null || $job->path !== $path) {
				throw new OrphanedTrashJobGoneException('The orphaned-sidecar trash job of this part is gone');
			}
			$job = $job->extended($parsed);
			$this->store->save($userId, $job->toArray());
			return ['job' => $job->view()];
		});
	}

	/**
	 * The user's job as the page shows it, null when there is none; read under the lock, so a worker's half-written save is never seen.
	 * @return array{job: ?View}
	 */
	public function status(IUser $user): array {
		return $this->locked($user->getUID(), fn (string $userId): array => ['job' => $this->load($userId)?->view()]);
	}

	/**
	 * Moves the job's next sidecars for at most `$seconds`, a chunk at a time, saving after each; another worker's job is left alone (XMP-009.26).
	 * @return array{job: ?View}
	 */
	#[\Override]
	public function step(IUser $user, int $seconds): array {
		$userId = $user->getUID();
		$token = $this->random->generate(16, ISecureRandom::CHAR_ALPHANUMERIC);
		$deadline = $this->time->getTime() + $seconds;
		$job = $this->claim($userId, $token);
		try {
			while ($job !== null && !$job->ended() && $job->heldBy($token)) {
				$job = $this->record($userId, $token, ...$this->trashChunk($user, $job, $this->leaseKeeper($userId, $token)));
				if ($this->time->getTime() >= $deadline) {
					break;
				}
			}
		} finally {
			if ($job?->heldBy($token) === true) {
				$this->release($userId, $token);
			}
		}
		return $this->status($user);
	}

	/**
	 * Asks the job to stop after the chunk in flight; a job no worker runs ends at once.
	 * @return array{job: ?View}
	 */
	public function stop(IUser $user): array {
		return $this->locked($user->getUID(), function (string $userId): array {
			$job = $this->load($userId)?->stopping($this->time->getTime());
			if ($job !== null) {
				$this->store->save($userId, $job->toArray());
			}
			return ['job' => $job?->view()];
		});
	}

	/** Forgets the user's ended job, so its report goes; a running job stays. */
	public function dismiss(IUser $user): void {
		$this->locked($user->getUID(), function (string $userId): void {
			if ($this->load($userId)?->ended() !== false) {
				$this->store->delete($userId);
			}
		});
	}

	/** Forgets the job of a user that no longer exists. */
	#[\Override]
	public function forget(string $userId): void {
		$this->store->delete($userId);
	}

	/**
	 * The users whose job may still move sidecars, for the cron job.
	 * @return list<string>
	 */
	#[\Override]
	public function users(): array {
		return $this->store->users();
	}

	/** The job, now held by `$token`, or null when there is none, it ended or another worker holds it. */
	private function claim(string $userId, string $token): ?OrphanedTrashJob {
		return $this->locked($userId, function (string $userId) use ($token): ?OrphanedTrashJob {
			$job = $this->load($userId);
			$now = $this->time->getTime();
			if ($job === null || $job->ended() || $job->heldByOther($token, $now)) {
				return null;
			}
			$job = $job->stop ? $job->ending(OrphanedTrashJob::STOPPED) : $job->leased(WorkerLease::from($token, $now));
			$this->store->save($userId, $job->toArray());
			return $job;
		});
	}

	/**
	 * The answers of the job's next chunk, and the end when the server cannot go on; an unexpected failure answers the chunk `failed`.
	 * @param \Closure(): void $afterEach
	 * @return array{list<array{fileId: int, result: TrashResult}>, ?string}
	 */
	private function trashChunk(IUser $user, OrphanedTrashJob $job, \Closure $afterEach): array {
		$chunk = $job->pending(self::CHUNK);
		try {
			return [$this->trash->trash($user, $chunk, $afterEach), null];
		} catch (OriginalsProtectedException) {
			return [[], 'protected'];
		} catch (TrashBinDisabledException) {
			return [[], 'trashBinDisabled'];
		} catch (\Throwable $e) {
			$this->logger->error('A chunk of the orphaned-sidecar trash job failed', ['user' => $user->getUID(), 'exception' => $e]);
			return [array_map(static fn (array $sidecar): array => ['fileId' => $sidecar['fileId'], 'result' => TrashResult::Failed], $chunk), null];
		}
	}

	/**
	 * Saves the chunk's answers and renews the lease, or ends the job with `$reason`; a job another worker took meanwhile stays as it is.
	 * @param list<array{fileId: int, result: TrashResult}> $answers
	 */
	private function record(string $userId, string $token, array $answers, ?string $reason): ?OrphanedTrashJob {
		return $this->locked($userId, function (string $userId) use ($token, $answers, $reason): ?OrphanedTrashJob {
			$job = $this->load($userId);
			if ($job === null || !$job->heldBy($token)) {
				return $job;
			}
			$job = $reason !== null ? $job->ending(OrphanedTrashJob::FAILED, $reason) : $job->answered($answers);
			if (!$job->ended()) {
				$job = $job->leased(WorkerLease::from($token, $this->time->getTime()));
			}
			$this->store->save($userId, $job->toArray());
			return $job;
		});
	}

	/** Renews the lease `$token` holds in the middle of a chunk; a failure is logged, so the chunk's answers stand. */
	private function renew(string $userId, string $token): void {
		try {
			$this->locked($userId, function (string $userId) use ($token): void {
				$job = $this->load($userId);
				if ($job !== null && $job->heldBy($token)) {
					$this->store->save($userId, $job->leased(WorkerLease::from($token, $this->time->getTime()))->toArray());
				}
			});
		} catch (\Throwable $e) {
			$this->logger->warning('Could not renew the lease of a trash run', ['user' => $userId, 'exception' => $e]);
		}
	}

	/** Lets go of the job `$token` holds, so the next worker need not wait for the lease. */
	private function release(string $userId, string $token): void {
		$this->locked($userId, function (string $userId) use ($token): void {
			$job = $this->load($userId);
			if ($job !== null && $job->heldBy($token)) {
				$this->store->save($userId, $job->leased(null)->toArray());
			}
		});
	}

	/**
	 * What a chunk runs after each of its files' moves: renews the lease once it is old enough, so a slow chunk keeps the job without a save per move.
	 * @return \Closure(): void
	 */
	private function leaseKeeper(string $userId, string $token): \Closure {
		$leasedAt = $this->time->getTime();
		return function () use ($userId, $token, &$leasedAt): void {
			$now = $this->time->getTime();
			if ($now - $leasedAt >= self::RENEW_AFTER_SECONDS) {
				$leasedAt = $now;
				$this->renew($userId, $token);
			}
		};
	}

	/** The user's stored job; one that cannot be read is logged and forgotten. Called only under the lock, so an unreadable file is not a save in flight. */
	private function load(string $userId): ?OrphanedTrashJob {
		$stored = $this->store->load($userId);
		if ($stored === null) {
			return null;
		}
		try {
			return OrphanedTrashJob::fromArray($stored);
		} catch (\UnexpectedValueException $e) {
			$this->logger->error('Forgot an orphaned-sidecar trash job that could not be read', ['user' => $userId, 'exception' => $e]);
			$this->store->delete($userId);
			return null;
		}
	}

	/** The lock each read and write of the user's job holds. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}

	/**
	 * Runs `$action` for the user while no other read and write of their job runs.
	 * @template T
	 * @param callable(string): T $action
	 * @return T
	 */
	private function locked(string $userId, callable $action): mixed {
		return $this->lock->run(self::lockKey($userId), fn (): mixed => $action($userId));
	}

	/**
	 * @param array<array-key, mixed> $sidecars
	 * @return non-empty-list<array{fileId: int, etag: string, path: string, size: int}>
	 * @throws InvalidRequestException
	 */
	private static function parse(array $sidecars): array {
		if (!array_is_list($sidecars) || $sidecars === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'sidecars must be a non-empty list');
		}
		if (count($sidecars) > self::MOST) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . self::MOST . ' sidecars');
		}
		$parsed = [];
		/** @var mixed $sidecar */
		foreach ($sidecars as $sidecar) {
			$fileId = is_array($sidecar) ? $sidecar['fileId'] ?? null : null;
			$etag = is_array($sidecar) ? $sidecar['etag'] ?? null : null;
			$path = is_array($sidecar) ? $sidecar['path'] ?? null : null;
			$size = is_array($sidecar) ? $sidecar['size'] ?? null : null;
			if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '' || !is_string($path) || !is_int($size) || $size < 0) {
				throw InvalidRequestException::because(Reason::BadValue, 'Each sidecar must have a positive fileId, an etag, a path and a size');
			}
			$parsed[] = ['fileId' => $fileId, 'etag' => $etag, 'path' => $path, 'size' => $size];
		}
		FileIds::eachOnce(array_column($parsed, 'fileId'));
		return $parsed;
	}
}
