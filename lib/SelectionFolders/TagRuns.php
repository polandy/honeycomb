<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Support\UserRuns;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Step 1 and *Remove these tags* as the user's one tag run: it goes on with the page closed, one worker at a time (SELFOLDERS-004, ADR 0134).
 * @psalm-import-type Failed from TagQueue
 * @psalm-type TagStatus = array{runId: string, state: string, mode: string, folders: list<int>, total: int, done: int, failedCount: int, failed: list<Failed>, unreached: list<array{folderId: int, fileId: int}>}
 */
final readonly class TagRuns implements UserRuns {
	/** The kind of the tag run. */
	public const string KIND = 'tag';
	private const string TAG = 'tag';
	private const string REMOVE = 'remove';
	/** Photos a chunk writes, so the count rises at least that often (SELFOLDERS-004.14). */
	private const int CHUNK = 10;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private TagRunService $service,
		private ScanStore $store,
		private TagQueue $queue,
		private PhotoTagger $tagger,
		private ServerRuns $runs,
		private RunGuard $guard,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Starts the tagging of the targets; while a run is on it answers that one and starts nothing.
	 * @return TagStatus
	 * @throws InvalidRequestException|ScanOnException|TagRunStartingException
	 */
	public function start(IUser $user, mixed $folders, mixed $targets): array {
		return $this->started($user, fn (): string => $this->service->tagging($user, $folders, $targets));
	}

	/**
	 * Starts the removal of every tag the log holds for the folders.
	 * @return TagStatus
	 * @throws InvalidRequestException|ScanOnException|TagRunStartingException
	 */
	public function remove(IUser $user, mixed $folders): array {
		return $this->started($user, fn (): string => $this->service->removal($user, $folders));
	}

	/**
	 * Tries the photos that failed again, but none that is gone.
	 * @return TagStatus
	 * @throws ScanOnException|TagRunNotFoundException|TagRunStartingException
	 */
	public function retry(IUser $user, string $runId): array {
		$this->known($user, $runId);
		return $this->started($user, function () use ($user, $runId): string {
			return $this->queue->retry($user->getUID(), $runId) ? $runId : throw new TagRunNotFoundException($runId);
		});
	}

	/**
	 * Works on the run for one chunk, unless another worker does, and answers it.
	 * @return TagStatus
	 * @throws TagRunNotFoundException
	 */
	public function run(IUser $user, string $runId): array {
		$this->known($user, $runId);
		return $this->step($user, 0) ?? throw new TagRunNotFoundException($runId);
	}

	/** @return ?TagStatus */
	#[\Override]
	public function step(IUser $user, int $seconds): ?array {
		$this->runs->step($user->getUID(), self::KIND, $seconds, fn (string $runId): bool => $this->chunk($user, $runId));
		return $this->current($user);
	}

	/**
	 * Pauses or stops the run after the chunk in flight.
	 * @return TagStatus
	 * @throws TagRunNotFoundException
	 */
	public function ask(IUser $user, string $runId, RunState $asked): array {
		$this->known($user, $runId);
		$this->runs->ask($user->getUID(), self::KIND, $asked);
		return $this->known($user, $runId);
	}

	/**
	 * Lets a paused or failed run go on from its place.
	 * @return TagStatus
	 * @throws ScanOnException|TagRunNotFoundException
	 */
	public function resume(IUser $user, string $runId): array {
		$this->known($user, $runId);
		$this->guard->ensureNoScan($user->getUID());
		$this->runs->resume($user->getUID(), self::KIND);
		return $this->known($user, $runId);
	}

	/**
	 * The user's run, on or ended and not dismissed; null without one.
	 * @return ?TagStatus
	 */
	public function current(IUser $user): ?array {
		$userId = $user->getUID();
		$run = $this->runs->find($userId, self::KIND);
		$header = $run === null || $run->id === '' ? null : $this->store->run($userId, $run->id);
		$tally = $header === null ? null : $this->queue->tally($userId, $header->runId);
		if ($run === null || $header === null || $tally === null) {
			return null;
		}
		$state = $run->shown() === RunState::Done->value && $tally['left'] > 0 ? RunState::Stopped->value : $run->shown();
		return [
			'runId' => $run->id,
			'state' => $state,
			'mode' => $tally['removing'] ? self::REMOVE : self::TAG,
			'folders' => $header->folderIds,
			'total' => $tally['total'],
			'done' => $tally['done'],
			'failedCount' => $tally['failed'],
			'failed' => $run->isOn() ? [] : $this->queue->failed($userId, $run->id),
			'unreached' => $run->isOn() || $tally['removing'] ? [] : $this->unreached($userId, $run->id),
		];
	}

	/** Forgets the user's ended run on every device; one that is on stays. */
	public function dismiss(IUser $user): void {
		$this->runs->dismiss($user->getUID(), self::KIND);
	}

	/**
	 * Changes a folder's tick, trip or kind; a new tag is refused during a run, and an ended run is forgotten, as it would write the old one.
	 * @param array<string, mixed> $changes
	 * @throws InvalidRequestException|TagRunOnException
	 */
	public function setFolder(IUser $user, ScanService $scans, int $folderId, array $changes): void {
		$changesTag = array_intersect(['trip', 'kind'], array_keys($changes)) !== [];
		if ($changesTag) {
			$this->guard->ensureNoTagRun($user->getUID());
		}
		$scans->setFolder($user, $folderId, $changes);
		if ($changesTag) {
			$this->dismiss($user);
		}
	}

	#[\Override]
	public function forget(string $userId): void {
		$this->runs->forget($userId, self::KIND);
		$this->queue->forgetUser($userId);
	}

	#[\Override]
	public function users(): array {
		return $this->runs->users(self::KIND);
	}

	/**
	 * @param \Closure(): string $prepare
	 * @return TagStatus
	 * @throws TagRunStartingException while another start still prepares its photos
	 */
	private function started(IUser $user, \Closure $prepare): array {
		$this->runs->start($user->getUID(), self::KIND, function () use ($user, $prepare): string {
			$this->guard->ensureNoScan($user->getUID());
			return $prepare();
		});
		return $this->current($user) ?? throw new TagRunStartingException('Another start still prepares its photos');
	}

	/**
	 * @return TagStatus the user's run, when it is the one named
	 * @throws TagRunNotFoundException
	 */
	private function known(IUser $user, string $runId): array {
		$current = $this->current($user);
		return $current !== null && $current['runId'] === $runId ? $current : throw new TagRunNotFoundException($runId);
	}

	/** Writes the next photos and answers whether none is left. */
	private function chunk(IUser $user, string $runId): bool {
		$userId = $user->getUID();
		$header = $this->store->run($userId, $runId) ?? throw new TagRunNotFoundException($runId);
		$removing = $this->queue->tally($userId, $runId)['removing'] ?? false;
		$files = new FolderFiles();
		foreach ($this->queue->next($userId, $runId, self::CHUNK) as $photo) {
			try {
				if ($removing) {
					$this->tagger->untag($user, $header->folderIds, $photo, $files);
				} else {
					$this->tagger->tag($user, $runId, $photo, $files);
				}
				$this->queue->settle($userId, $photo->id);
			} catch (PhotoNotTaggedException $failure) {
				$this->queue->settle($userId, $photo->id, $failure->failure, $failure->path ?? $this->scannedPath($userId, $photo->fileId));
			} catch (\Throwable $failure) {
				// One photo must not end the run; a broken database throws again below.
				$this->logger->error('A photo of a tag run failed', ['user' => $userId, 'fileId' => $photo->fileId, 'exception' => $failure]);
				$this->queue->settle($userId, $photo->id, TagFailure::Unsaved, $this->scannedPath($userId, $photo->fileId));
			}
		}
		return $this->queue->next($userId, $runId, 1) === [];
	}

	private function scannedPath(string $userId, int $fileId): string {
		return ($this->store->rows($userId, [$fileId])[0] ?? null)?->path ?? '';
	}

	/** @return list<array{folderId: int, fileId: int}> the photos an ended run logged but did not write (SELFOLDERS-005.15) */
	private function unreached(string $userId, string $runId): array {
		$photos = $this->queue->unended($userId, $runId, self::CHUNK);
		$logged = [];
		foreach ($this->store->taggedEntries($userId, array_map(static fn (QueuedPhoto $photo): int => $photo->fileId, $photos)) as $entry) {
			if ($entry->runId === $runId) {
				$logged[] = ['folderId' => $entry->folderId, 'fileId' => $entry->fileId];
			}
		}
		return $logged;
	}
}
