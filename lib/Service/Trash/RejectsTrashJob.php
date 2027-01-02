<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\RejectsTrashRuns;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\Service\Files\UserPhotos;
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
 * Runs a confirmed delete of rejected pictures as a server job of the user: started by the page, run a chunk at a time by the page or the cron job, one worker at a time (DELETE-005.44–.48, ADR 0108).
 * @psalm-import-type View from RejectsTrashRun
 * @psalm-import-type RunPicture from RejectsTrashRun
 */
final class RejectsTrashJob implements UserRuns {
	private const string LOCK_PREFIX = 'honeycomb/rejects-trash-run/';
	/** Pictures one trash call carries; the run is saved after each (ADR 0093's chunk limits). */
	public const int CHUNK_PICTURES = 10;
	/** Files one trash call carries at most. */
	public const int CHUNK_FILES = 500;
	/** How long a worker holds the run after its last saved chunk or renewal; a worker that died lets it go after this (DELETE-005.47). */
	public const int LEASE_SECONDS = WorkerLease::SECONDS;
	/** How old a lease gets before a worker in the middle of a chunk renews it. */
	private const int RENEW_AFTER_SECONDS = 60;

	public function __construct(
		private RejectsTrashRuns $store,
		private TrashService $trash,
		private UserJobLock $lock,
		private ITimeFactory $time,
		private ISecureRandom $random,
		private IAppManager $appManager,
		private OriginalsGuard $originals,
		private UserPhotos $photos,
		private FlagStore $flags,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Stores the confirmed pictures as the user's run, or adds them to the run that is on, and answers it in full; an ended run is replaced.
	 * @param array<array-key, mixed> $pictures
	 * @return array{run: View}
	 * @throws InvalidRequestException for a malformed list; nothing is stored
	 * @throws OriginalsProtectedException while the admin protects the originals
	 * @throws TrashBinDisabledException when deleting would not be restorable
	 */
	public function start(IUser $user, array $pictures): array {
		$parsed = RejectsTrashRunForm::pictures($pictures);
		$this->originals->refuse();
		if (!$this->appManager->isEnabledForUser('files_trashbin', $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		$parsed = $this->withRows($user, $parsed);
		return $this->locked($user->getUID(), function (string $userId) use ($parsed): array {
			$run = $this->load($userId);
			$run = $run === null || $run->ended() ? RejectsTrashRun::of('run-' . $this->random->generate(12, ISecureRandom::CHAR_ALPHANUMERIC), $parsed) : $run->joined($parsed);
			$this->store->save($userId, $run->toArray());
			return ['run' => $run->view(0, true)];
		});
	}

	/**
	 * Joins a later part of a start to the user's run `$runId` and answers the run without its pictures (DELETE-005.53).
	 * @param array<array-key, mixed> $pictures
	 * @return array{run: View}
	 * @throws InvalidRequestException for a malformed list; nothing is stored
	 * @throws RejectsRunGoneException when the user's run is another or none
	 * @throws OriginalsProtectedException while the admin protects the originals
	 */
	public function add(IUser $user, string $runId, array $pictures): array {
		$parsed = RejectsTrashRunForm::pictures($pictures);
		$this->originals->refuse();
		$parsed = $this->withRows($user, $parsed);
		return $this->locked($user->getUID(), function (string $userId) use ($runId, $parsed): array {
			$run = $this->load($userId);
			if ($run === null || $run->id !== $runId) {
				throw new RejectsRunGoneException('The delete run of this part is gone');
			}
			$run = $run->extended($parsed);
			$this->store->save($userId, $run->toArray());
			return ['run' => $run->view(0, false)];
		});
	}

	/**
	 * The user's run as the page shows it from the cursor `$after`, null when there is none; read under the lock, so a half-written save is never seen.
	 * @return array{run: ?View}
	 */
	public function status(IUser $user, int $after, bool $full): array {
		return $this->locked($user->getUID(), fn (string $userId): array => ['run' => $this->load($userId)?->view($after, $full)]);
	}

	/**
	 * Moves the run's next pictures for at most `$seconds`, a chunk at a time, saving after each, then answers it from `$after`; a run another worker holds is left alone (DELETE-005.45).
	 * @return array{run: ?View}
	 */
	#[\Override]
	public function step(IUser $user, int $seconds, int $after = 0): array {
		$userId = $user->getUID();
		$token = $this->random->generate(16, ISecureRandom::CHAR_ALPHANUMERIC);
		$deadline = $this->time->getTime() + $seconds;
		$run = $this->claim($userId, $token);
		try {
			while ($run !== null && !$run->ended() && $run->heldBy($token)) {
				$chunk = $run->pending(self::CHUNK_PICTURES, self::CHUNK_FILES);
				[$answers, $reason] = $this->trashChunk($user, $run, $chunk, $this->leaseKeeper($userId, $token));
				$run = $this->record($userId, $token, $run, $chunk, $answers, $reason);
				if ($answers === null || $this->time->getTime() >= $deadline) {
					break;
				}
			}
		} finally {
			if ($run?->heldBy($token) === true) {
				$this->release($userId, $token);
			}
		}
		return $this->status($user, $after, false);
	}

	/**
	 * Asks the run to stop after the chunk in flight; a run no worker holds ends at once (DELETE-005.12).
	 * @return array{run: ?View}
	 */
	public function stop(IUser $user, int $after): array {
		return $this->change($user, $after, fn (RejectsTrashRun $run): RejectsTrashRun => $run->stopping($this->time->getTime()));
	}

	/**
	 * *Try again*: queues the failed pictures again with the files and ETags of the start (DELETE-005.29).
	 * @return array{run: ?View}
	 */
	public function retry(IUser $user, int $after): array {
		return $this->change($user, $after, static fn (RejectsTrashRun $run): RejectsTrashRun => $run->retried());
	}

	/**
	 * Queues the confirmed files the trash bin would not keep again, to be deleted for good (DELETE-005.14).
	 * @param array<array-key, mixed> $fileIds
	 * @return array{run: ?View}
	 * @throws InvalidRequestException for a malformed list
	 * @throws OriginalsProtectedException while the admin protects the originals
	 */
	public function permanently(IUser $user, array $fileIds, int $after): array {
		if (!array_is_list($fileIds) || $fileIds === [] || array_filter($fileIds, static fn (mixed $id): bool => !is_int($id)) !== []) {
			throw InvalidRequestException::because(Reason::BadValue, 'fileIds must be a non-empty list of file ids');
		}
		$this->originals->refuse();
		/** @var list<int> $fileIds */
		return $this->change($user, $after, static fn (RejectsTrashRun $run): RejectsTrashRun => $run->permanently($fileIds));
	}

	/** Forgets the user's ended run, so its end leaves the strip on every device; a running run stays. */
	public function dismiss(IUser $user): void {
		$this->locked($user->getUID(), function (string $userId): void {
			if ($this->load($userId)?->ended() !== false) {
				$this->store->delete($userId);
			}
		});
	}

	/** Forgets the run of a user that no longer exists. */
	#[\Override]
	public function forget(string $userId): void {
		$this->store->delete($userId);
	}

	/**
	 * The users whose run may still move pictures, for the cron job.
	 * @return list<string>
	 */
	#[\Override]
	public function users(): array {
		return $this->store->users();
	}

	/**
	 * The pictures, each chosen one with the flags its rows have now, so a flag set later keeps it; a file the user cannot reach has none (ADR 0138).
	 * @param non-empty-list<RunPicture> $pictures
	 * @return non-empty-list<RunPicture>
	 * @throws \OCP\DB\Exception when the rows cannot be read; nothing is stored
	 */
	private function withRows(IUser $user, array $pictures): array {
		$fileIds = array_merge([], ...array_map(static fn (array $picture): array => isset($picture['flag']) ? array_column($picture['files'], 'fileId') : [], $pictures));
		$reached = $this->photos->photos($user, $fileIds);
		$rows = $reached === [] ? [] : array_map(static fn (FileFlag $row): string => $row->flag->value, $this->flags->find($reached));
		return array_map(static fn (array $picture): array => isset($picture['flag']) ? ['rows' => self::rowsWhenChosen($picture['flag'], array_intersect_key($rows, array_flip(array_column($picture['files'], 'fileId'))))] + $picture : $picture, $pictures);
	}

	/**
	 * The flags a chosen picture's rows had when the user chose it: when none says the flag they saw, it was decided anew before it arrived, so the flag they saw stands for each.
	 * @param array<int, string> $rows by file id
	 * @return array<int, string>
	 */
	private static function rowsWhenChosen(string $shown, array $rows): array {
		return in_array($shown, $rows, true) ? $rows : array_fill_keys(array_keys($rows), $shown);
	}

	/**
	 * Applies `$change` to the user's run under the lock and answers it from `$after`.
	 * @param callable(RejectsTrashRun): RejectsTrashRun $change
	 * @return array{run: ?View}
	 */
	private function change(IUser $user, int $after, callable $change): array {
		return $this->locked($user->getUID(), function (string $userId) use ($change, $after): array {
			$run = $this->load($userId);
			if ($run !== null) {
				$run = $change($run);
				$this->store->save($userId, $run->toArray());
			}
			return ['run' => $run?->view($after, false)];
		});
	}

	/** The run, now held by `$token`, or null when there is none, it ended or another worker holds it. */
	private function claim(string $userId, string $token): ?RejectsTrashRun {
		return $this->locked($userId, function (string $userId) use ($token): ?RejectsTrashRun {
			$run = $this->load($userId);
			$now = $this->time->getTime();
			if ($run === null || $run->ended() || $run->heldByOther($token, $now)) {
				return null;
			}
			$run = $run->stop ? $run->ending(RejectsTrashRun::STOPPED) : $run->leased(WorkerLease::from($token, $now));
			$this->store->save($userId, $run->toArray());
			return $run;
		});
	}

	/**
	 * The answers of the chunk, each picture checked as its kind asks (`RejectsTrashRun::calls`), and the end when the server cannot go on; null answers when a trash call threw (DELETE-006.12).
	 * @param array<int, list<array{fileId: int, etag: string, permanent?: true}>> $chunk
	 * @param \Closure(): void $afterEach
	 * @return array{?array<int, list<array{fileId: int, result: TrashResult}>>, ?string}
	 */
	private function trashChunk(IUser $user, RejectsTrashRun $run, array $chunk, \Closure $afterEach): array {
		if ($chunk === []) {
			return [[], null];
		}
		try {
			$answers = [];
			foreach ($run->calls($chunk) as $call) {
				$rules = $call['subfolders'] === null ? null : PairingRules::fromRequest(null, null, ...$call['subfolders']);
				$answers += array_combine(array_keys($call['pictures']), $this->trash->trash($user, array_values($call['pictures']), $call['expect'], $call['keeps'], afterEach: $afterEach, rules: $rules, chosen: $call['chosen']));
			}
			$this->logIfNothingMoved($user, array_values($answers));
			$ordered = [];
			foreach (array_keys($chunk) as $id) {
				$ordered[$id] = $answers[$id];
			}
			return [$ordered, null];
		} catch (OriginalsProtectedException) {
			return [[], 'protected'];
		} catch (TrashBinDisabledException) {
			return [[], 'trashBinDisabled'];
		} catch (\Throwable $e) {
			$this->logger->error('A chunk of the delete-rejected run failed; it is sent again', ['user' => $user->getUID(), 'exception' => $e]);
			return [null, null];
		}
	}

	/**
	 * Warns with the count of each result when a chunk moved no file and not all were gone already, so a failing run can be told from the log.
	 * @param list<list<array{fileId: int, result: TrashResult}>> $answers
	 */
	private function logIfNothingMoved(IUser $user, array $answers): void {
		$counts = array_count_values(array_map(static fn (array $file): string => $file['result']->value, array_merge(...$answers)));
		$moved = ($counts[TrashResult::Trashed->value] ?? 0) + ($counts[TrashResult::Deleted->value] ?? 0);
		if ($moved === 0 && array_keys($counts) !== [TrashResult::NotFound->value]) {
			$this->logger->warning('A chunk of the delete-rejected run moved no file', ['user' => $user->getUID(), 'pictures' => count($answers), 'results' => $counts]);
		}
	}

	/**
	 * Saves the answers of the chunk sent from `$sent` and renews the lease, ends the run with `$reason`, or counts a thrown call; a run another worker took meanwhile stays as it is.
	 * @param array<int, list<array{fileId: int, etag: string, permanent?: true}>> $chunk
	 * @param ?array<int, list<array{fileId: int, result: TrashResult}>> $answers
	 */
	private function record(string $userId, string $token, RejectsTrashRun $sent, array $chunk, ?array $answers, ?string $reason): ?RejectsTrashRun {
		return $this->locked($userId, function (string $userId) use ($token, $sent, $chunk, $answers, $reason): ?RejectsTrashRun {
			$run = $this->load($userId);
			if ($run === null || !$run->heldBy($token)) {
				return $run;
			}
			$run = match (true) {
				$reason !== null => $run->ending(RejectsTrashRun::FAILED, $reason),
				$answers === null => $run->threw($chunk),
				default => $run->answered($run->standing($answers, $sent)),
			};
			if (!$run->ended()) {
				$run = $run->leased(WorkerLease::from($token, $this->time->getTime()));
			}
			$this->store->save($userId, $run->toArray());
			return $run;
		});
	}

	/** Renews the lease `$token` holds in the middle of a chunk; a failure is logged, so the chunk's answers stand. */
	private function renew(string $userId, string $token): void {
		try {
			$this->locked($userId, function (string $userId) use ($token): void {
				$run = $this->load($userId);
				if ($run !== null && $run->heldBy($token)) {
					$this->store->save($userId, $run->leased(WorkerLease::from($token, $this->time->getTime()))->toArray());
				}
			});
		} catch (\Throwable $e) {
			$this->logger->warning('Could not renew the lease of a trash run', ['user' => $userId, 'exception' => $e]);
		}
	}

	/** Lets go of the run `$token` holds, so the next worker need not wait for the lease. */
	private function release(string $userId, string $token): void {
		$this->locked($userId, function (string $userId) use ($token): void {
			$run = $this->load($userId);
			if ($run !== null && $run->heldBy($token)) {
				$this->store->save($userId, $run->leased(null)->toArray());
			}
		});
	}

	/**
	 * What a chunk runs after each of its files' moves: renews the lease once it is old enough, so a slow chunk keeps the run without a save per move.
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

	/** The user's stored run; one that cannot be read is logged and forgotten. Called only under the lock, so an unreadable file is not a save in flight. */
	private function load(string $userId): ?RejectsTrashRun {
		$stored = $this->store->load($userId);
		if ($stored === null) {
			return null;
		}
		try {
			return RejectsTrashRun::fromArray($stored);
		} catch (\UnexpectedValueException $e) {
			$this->logger->error('Forgot a delete-rejected run that could not be read', ['user' => $userId, 'exception' => $e]);
			$this->store->delete($userId);
			return null;
		}
	}

	/** The lock each read and write of the user's run holds. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}

	/**
	 * Runs `$action` for the user while no other read and write of their run runs.
	 * @template T
	 * @param callable(string): T $action
	 * @return T
	 */
	private function locked(string $userId, callable $action): mixed {
		return $this->lock->run(self::lockKey($userId), fn (): mixed => $action($userId));
	}
}
