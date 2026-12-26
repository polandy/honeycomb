<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/**
 * Reads ahead, a bounded run at a time, what a scan of the user's candidate folders needs, in the order the scan searches (SELFOLDERS-002.29 to 002.34, ADR 0131).
 * It writes only its own table and the shared content hashes, never a photo and never the last scan's rows.
 */
final readonly class ReadAhead {
	/** Files read between two saves and two looks whether the user works. */
	public const int BATCH = 20;
	/** How long a user whose files are all read, or who has no candidate, is left alone. */
	public const int IDLE_SECONDS = 3_600;
	private const string LOCK_PREFIX = 'honeycomb/selection-read-ahead/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private CandidateFolders $candidates,
		private ScanListing $listing,
		private PhotoReader $reader,
		private ScanStore $scans,
		private ReadAheadStore $ahead,
		private ReadAheadStates $states,
		private VisualHashStore $visualHashes,
		private UserWork $work,
		private ILockingProvider $locks,
		private ITimeFactory $time,
	) {
	}

	/** When the user is due: the lower, the longer they wait; null while they are left alone. */
	public function dueSince(string $userId): ?int {
		$nextAt = $this->states->get($userId)->nextAt ?? 0;
		return $nextAt <= $this->time->getTime() ? $nextAt : null;
	}

	/**
	 * How far the reading ahead is, for the page; null once it is complete or without a candidate. A total of 0 says it has not begun.
	 * @return ?array{done: int, total: int}
	 */
	public function progress(IUser $user): ?array {
		$state = $this->states->get($user->getUID());
		if ($state === null) {
			return $this->candidates->paths($user) === [] ? null : ['done' => 0, 'total' => 0];
		}
		return $state->complete ? null : ['done' => $state->done, 'total' => $state->total];
	}

	/** Reads on for at most `$seconds`, but at least one file; nothing happens while the user's scan or another run works, or another reading ahead of the user runs. */
	public function run(IUser $user, int $seconds): void {
		$userId = $user->getUID();
		$until = $this->time->getTime() + $seconds;
		if ($this->work->isWorking($userId)) {
			return;
		}
		$lock = UserLockKey::of(self::LOCK_PREFIX, $userId);
		try {
			$this->locks->acquireLock($lock, ILockingProvider::LOCK_EXCLUSIVE);
		} catch (LockedException) {
			return;
		}
		try {
			$this->locked($user, $until);
		} finally {
			$this->locks->releaseLock($lock, ILockingProvider::LOCK_EXCLUSIVE);
		}
	}

	private function locked(IUser $user, int $until): void {
		$userId = $user->getUID();
		$before = $this->states->get($userId);
		$folders = $this->candidates->paths($user);
		if ($folders === []) {
			if ($before !== null && $before->total > 0) {
				$this->ahead->forgetUser($userId);
			}
			$this->put($userId, 0, 0, true);
			return;
		}
		$copies = $this->listing->copies($user, $folders);
		$library = $this->listing->library($user, $copies->folderIds);
		$rows = $this->known($userId, [...$library, ...$copies->rows]);
		$need = new ReadNeed($copies->rows);
		// A file the cache holds no etag of has no version to keep values for.
		$open = array_values(array_filter(self::inSearchOrder($copies->rows, $library, $folders), static fn (int $fileId): bool => $rows[$fileId]->etag !== '' && $need->isOpen($rows[$fileId])));
		$turn = new ReadAheadTurn($this->ahead, $this->work, $this->time, $userId, $until, $rows);
		$report = fn (int $left, int $total): mixed => $this->put($userId, $total - $left, $total, false);
		if ($open === [] && $before?->complete === true) {
			$this->put($userId, count($rows), count($rows), true);
			return;
		}
		if (!$turn->read($open, fn (FileRow $row): FileRow => $this->reader->read($user, $row, $need->wantsHash($row)), fn (int $left): mixed => $report($left, count($rows)))) {
			return;
		}
		$compared = $this->compared($turn->rows(), $copies->rows, $folders);
		$pixels = array_values(array_filter($compared, static fn (int $fileId): bool => !$turn->rows()[$fileId]->hasPixelHash()));
		$total = count($rows);
		if ($turn->read($pixels, fn (FileRow $row): FileRow => $this->reader->withPixelHash($user, $row), fn (int $left): mixed => $report($left, $total))) {
			$this->put($userId, $total, $total, true);
		}
	}

	/**
	 * The listed rows by file id with what the scans and the earlier runs read of their etag; the rows read ahead of files no longer listed are dropped.
	 * @param list<FileRow> $listed a later row of a file wins
	 * @return array<int, FileRow>
	 */
	private function known(string $userId, array $listed): array {
		$scanned = [];
		foreach ($this->scans->files($userId) as $row) {
			$scanned[$row->fileId] = $row;
		}
		$ahead = $this->ahead->all($userId);
		$rows = [];
		foreach ($listed as $row) {
			$row = isset($scanned[$row->fileId]) ? $row->filledFrom($scanned[$row->fileId]) : $row;
			$rows[$row->fileId] = isset($ahead[$row->fileId]) ? $row->filledFrom($ahead[$row->fileId]) : $row;
		}
		$this->ahead->drop($userId, array_keys(array_diff_key($ahead, $rows)));
		return $rows;
	}

	/**
	 * The file ids as the scan reads them: the copies, then the library level by level outward from the folders, then the rest.
	 * @param list<FileRow> $copies
	 * @param list<FileRow> $library
	 * @param array<int, string> $folders
	 * @return list<int>
	 */
	private static function inSearchOrder(array $copies, array $library, array $folders): array {
		$order = [];
		foreach ($copies as $row) {
			$order[$row->fileId] = true;
		}
		$pending = array_fill_keys(array_keys($folders), true);
		for ($level = 1; ($searched = SearchLevels::searched($folders, $pending, $level)) !== []; $level++) {
			foreach (SearchLevels::below($library, array_values(array_unique($searched))) as $row) {
				$order[$row->fileId] = true;
			}
		}
		foreach ($library as $row) {
			$order[$row->fileId] = true;
		}
		return array_keys($order);
	}

	/**
	 * The files whose pixels a scan of all the candidates would compare: each matched copy of other bytes and its original (ADR 0106).
	 * @param array<int, FileRow> $rows
	 * @param list<FileRow> $copyRows
	 * @param array<int, string> $folders
	 * @return list<int>
	 */
	private function compared(array $rows, array $copyRows, array $folders): array {
		$copies = ScanService::pictures(array_map(static fn (FileRow $row): FileRow => $rows[$row->fileId], $copyRows));
		$library = array_values(array_filter($rows, static fn (FileRow $row): bool => $row->kind === FileRow::LIBRARY));
		$matcher = new LevelMatcher($folders, new StoredVisualHashes($this->visualHashes));
		$settled = [];
		$compared = [];
		for ($level = 1; SearchLevels::searched($folders, SearchLevels::pending($copies, $settled), $level) !== []; $level++) {
			foreach ($matcher->results($copies, $settled, $library, $level) as $result) {
				if ($result->isSettled()) {
					$settled[$result->copyId] = true;
					foreach ($result->comparable() ?? [] as $row) {
						$compared[$row->fileId] = true;
					}
				}
			}
		}
		return array_keys($compared);
	}

	/** Stores the state; a complete one is looked at again in an hour, an open one at the next run. */
	private function put(string $userId, int $done, int $total, bool $complete): void {
		$now = $this->time->getTime();
		$this->states->put($userId, new ReadAheadState($done, $total, $complete, $complete ? $now + self::IDLE_SECONDS : $now));
	}
}
