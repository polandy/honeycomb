<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\HashKind;
use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Domain\Store\HashFailureStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Support\RetryOnConflict;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Hashes the photos of a folder without a current visual hash on the server, a bounded run at a time, resumable; a photo that failed at its etag is counted, not loaded (SERIES-011, ADR 0098, ADR 0111). */
final class ServerHashRun {
	/** Photos one page looks at; the cursor is saved after each page. */
	public const int PAGE_SIZE = 100;
	/** Seconds after which a run starts no further page. */
	public const int BUDGET_SECONDS = 60;
	/** The failed paths a state keeps. */
	public const int FAILED_PATHS = 20;
	/** The method of `DifferenceHash`, the browser's `VISUAL_HASH_METHOD`. */
	public const int METHOD = DifferenceHash::METHOD;
	private const string LOCK_PREFIX = 'honeycomb/hash-run/';
	private const string FOLDER_NOT_FOUND = 'folder-not-found';
	private const string FOLDER_NOT_READABLE = 'folder-not-readable';

	private MissingVisualHashes $missing;

	public function __construct(
		private UserFolderResolver $folders,
		private VisualHashStore $store,
		private HashFailureStore $failures,
		private HashSource $source,
		private HashRunStates $states,
		private ILockingProvider $locks,
		private ITimeFactory $time,
		private LoggerInterface $logger,
		int $pageSize = self::PAGE_SIZE,
	) {
		$this->missing = new MissingVisualHashes($folders, $store, $pageSize);
	}

	/**
	 * Runs the folder's pass for up to `$budgetSeconds` and returns its state, or null when another run of the user holds the lock.
	 * @throws \Throwable what broke the run off; the state is `failed` with the reason `error` and the next run goes on from its last page
	 */
	public function run(IUser $user, string $path, int $budgetSeconds = self::BUDGET_SECONDS): ?HashRunState {
		$lock = self::lockKey($user->getUID());
		try {
			$this->locks->acquireLock($lock, ILockingProvider::LOCK_EXCLUSIVE);
		} catch (LockedException) {
			return null;
		}
		try {
			return $this->locked($user, $path, $budgetSeconds);
		} finally {
			$this->locks->releaseLock($lock, ILockingProvider::LOCK_EXCLUSIVE);
		}
	}

	/** The lock a run of the user holds while it works. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}

	private function locked(IUser $user, string $path, int $budgetSeconds): HashRunState {
		$userId = $user->getUID();
		$stored = $this->states->get($userId, $path);
		$now = $this->time->getTime();
		try {
			/** @psalm-suppress RedundantCastGivenDocblockType A folder without an etag in the cache gives null. */
			$etag = (string)$this->folders->folder($user, $path)->getEtag();
		} catch (FolderNotFoundException) {
			return $this->put($userId, ($stored ?? new HashRunState($path, HashRunStatus::Pending))->failedBecause(self::FOLDER_NOT_FOUND, $now));
		} catch (FolderNotReadableException) {
			return $this->put($userId, ($stored ?? new HashRunState($path, HashRunStatus::Pending))->failedBecause(self::FOLDER_NOT_READABLE, $now));
		}
		if ($stored?->status === HashRunStatus::Done && $stored->startEtag === $etag) {
			return $stored;
		}
		$state = $stored !== null && $stored->goesOn() ? $stored : HashRunState::started($path, $etag, $now);
		$started = $now;
		try {
			do {
				$state = $this->page($user, $state);
				$this->states->put($userId, $state);
			} while ($state->status === HashRunStatus::Running && $this->time->getTime() - $started < $budgetSeconds);
		} catch (\Throwable $e) {
			$this->put($userId, $state->failedBecause(HashRunState::ERROR, $this->time->getTime()));
			throw $e;
		}
		return $state;
	}

	/** Hashes one page after the state's cursor and saves its hashes; the state after it. */
	private function page(IUser $user, HashRunState $state): HashRunState {
		$page = $this->missing->page($user, $state->path, $state->cursor, self::METHOD);
		$recorded = $page['pictures'] === [] ? [] : $this->failures->find(HashKind::Visual, array_column($page['pictures'], 'fileId'));
		$hashes = [];
		$failed = [];
		foreach ($page['pictures'] as $picture) {
			if (($recorded[$picture['fileId']] ?? null) === $picture['etag']) {
				$failed[] = $picture['path'];
				continue;
			}
			try {
				$hashes[] = $this->source->visual($user, $picture['fileId'])->by($user->getUID());
			} catch (\Exception $e) {
				$this->logger->warning('A photo could not be hashed on the server', ['fileId' => $picture['fileId'], 'exception' => $e]);
				$failed[] = $picture['path'];
				if ($e instanceof HashFailedException) {
					$this->failures->record(HashKind::Visual, $picture['fileId'], $picture['etag']);
				}
			}
		}
		if ($hashes !== []) {
			RetryOnConflict::run(fn () => $this->store->replace($hashes));
		}
		return $state->afterPage(count($page['pictures']), count($hashes), $failed, $page['nextCursor'], self::FAILED_PATHS, $this->time->getTime());
	}

	private function put(string $userId, HashRunState $state): HashRunState {
		$this->states->put($userId, $state);
		return $state;
	}
}
