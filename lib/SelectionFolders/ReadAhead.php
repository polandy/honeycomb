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
use Psr\Log\LoggerInterface;

/**
 * Reads ahead, a bounded run at a time, what a scan of the user's candidate folders needs, in the order the scan searches (SELFOLDERS-002.29 to 002.34, 002.45, ADR 0131).
 * It writes only its own table and the shared content hashes, never a photo and never the last scan's rows.
 */
final readonly class ReadAhead {
	/** Files read between two saves and two looks whether the user works. */
	public const int BATCH = 20;
	/** How long a user whose files are all read, or who has no candidate, is left alone. */
	public const int IDLE_SECONDS = 3_600;
	/** Library files listed at a time, whole folders only (SELFOLDERS-002.45). */
	private const int BLOCK_FILES = 5_000;
	/** The bound of the memory: the most files held as rows at once, about 3 KB each. */
	private const int MAX_HELD = 120_000;
	/** The most files of the library, whose ids are held for one look, about 40 bytes each. */
	private const int MAX_FILES = 1_000_000;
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
		private LoggerInterface $logger,
		private int $blockFiles = self::BLOCK_FILES,
		private int $maxHeld = self::MAX_HELD,
		private int $maxFiles = self::MAX_FILES,
	) {
	}

	/** When the user is due: the lower, the longer they wait; null while they are left alone. */
	public function dueSince(string $userId): ?int {
		$nextAt = $this->states->get($userId)->nextAt ?? 0;
		return $nextAt <= $this->time->getTime() ? $nextAt : null;
	}

	/**
	 * How far the reading ahead is, for the page; null once it is complete, too large or without a candidate. A total of 0 says it has not begun.
	 * @return ?array{done: int, total: int}
	 */
	public function progress(IUser $user): ?array {
		$state = $this->states->get($user->getUID());
		if ($state === null) {
			return $this->candidates->paths($user) === [] ? null : ['done' => 0, 'total' => 0];
		}
		return $state->complete || $state->tooLarge ? null : ['done' => $state->done, 'total' => $state->total];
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
		try {
			$this->read($user, $until, $folders, $before);
		} catch (LibraryTooLargeException $tooLarge) {
			if ($before?->tooLarge !== true) {
				$this->logger->warning('The library is too large to read ahead for the selection folders', ['user' => $userId, 'exception' => $tooLarge]);
			}
			$last = $this->states->get($userId);
			$this->states->put($userId, new ReadAheadState($last->done ?? 0, $last->total ?? 0, false, $this->time->getTime() + self::IDLE_SECONDS, true));
		}
	}

	/**
	 * Lists the library a block at a time: once to count, then the blocks with an open file to read them, then all to match (SELFOLDERS-002.45).
	 * @param array<int, string> $folders
	 * @throws LibraryTooLargeException
	 */
	private function read(IUser $user, int $until, array $folders, ?ReadAheadState $before): void {
		$userId = $user->getUID();
		$copies = $this->listing->copies($user, $folders, $this->maxHeld);
		$blocks = $this->listing->blocks($user, $copies->folderIds, $folders, $this->blockFiles);
		$sizes = array_map(static fn (LibraryBlock $block): int => $block->files, $blocks);
		$held = count($copies->rows) + max([0, ...$sizes]);
		self::keepWithin($held, $this->maxHeld);
		self::keepWithin(count($copies->rows) + array_sum($sizes), $this->maxFiles);

		$known = new KnownRows($this->scans, $this->ahead, $userId);
		$rowsOf = fn (?LibraryBlock $block): array => $known->of($block === null ? $copies->rows : $this->listing->blockRows($user, $block));
		$need = new ReadNeed($copies->rows);
		// A file the cache holds no etag of has no version to keep values for.
		$isOpen = static fn (FileRow $row): bool => $row->etag !== '' && $need->isOpen($row);
		$parts = [null, ...$blocks];
		$listed = [];
		$open = [];
		foreach ($parts as $index => $part) {
			$rows = $rowsOf($part);
			$listed += array_fill_keys(array_keys($rows), true);
			$open[$index] = count(array_filter($rows, $isOpen));
			// Else the block stays held while the next one is loaded.
			unset($rows);
		}
		$known->dropUnlisted($listed);
		$total = count($listed);
		unset($listed);
		$left = array_sum($open);
		if ($left === 0 && $before?->complete === true && $before->hasCurrentPixels()) {
			$this->put($userId, $total, $total, true);
			return;
		}
		$unread = static function () use ($parts, $open, $rowsOf, $isOpen): \Generator {
			foreach ($parts as $index => $part) {
				if ($open[$index] > 0) {
					yield from array_filter($rowsOf($part), $isOpen);
				}
			}
		};
		$turn = new ReadAheadTurn($this->ahead, $this->work, $this->time, $userId, $until);
		$report = fn (int $left): mixed => $this->put($userId, $total - $left, $total, false, $before?->tooLarge === true);
		if (!$turn->read($unread(), $left, fn (FileRow $row): FileRow => $this->reader->read($user, $row, $need->wantsHash($row)), $report)) {
			return;
		}
		$copyRows = $rowsOf(null);
		$candidates = new OriginalCandidates($copyRows);
		$library = [];
		foreach ($blocks as $block) {
			array_push($library, ...$candidates->of($rowsOf($block)));
			self::keepWithin($held + count($library), $this->maxHeld);
		}
		$pixels = array_filter($this->compared($copyRows, $library, $folders), static fn (FileRow $row): bool => !$row->hasPixelHash() || $row->isPixelTryOpen());
		// Else they take the memory a photo needs.
		unset($candidates, $copyRows, $library);
		if ($turn->read($pixels, count($pixels), fn (FileRow $row): FileRow => $this->withPixelHash($user, $row), $report)) {
			$this->put($userId, $total, $total, true);
		}
	}

	/** Saves the try before the photo is decoded and the hash right after, so a photo that ends the process costs no other one its hash (SELFOLDERS-002.46). */
	private function withPixelHash(IUser $user, FileRow $row): FileRow {
		$this->ahead->save($user->getUID(), [$row->withPixelTry()]);
		$hashed = $this->reader->withPixelHash($user, $row);
		$this->ahead->save($user->getUID(), [$hashed]);
		return $hashed;
	}

	/** @throws LibraryTooLargeException */
	private static function keepWithin(int $files, int $limit): void {
		if ($files > $limit) {
			throw new LibraryTooLargeException("$files files, at most $limit");
		}
	}

	/**
	 * The files whose pixels a scan of all the candidates would compare: each matched copy of other bytes and its original (ADR 0106).
	 * @param array<int, FileRow> $copyRows
	 * @param list<FileRow> $library the pictures a copy may match
	 * @param array<int, string> $folders
	 * @return array<int, FileRow> by file id
	 */
	private function compared(array $copyRows, array $library, array $folders): array {
		$copies = ScanService::pictures(array_values($copyRows));
		$matcher = new LevelMatcher($folders, new StoredVisualHashes($this->visualHashes));
		$settled = [];
		$compared = [];
		for ($level = 1; SearchLevels::searched($folders, SearchLevels::pending($copies, $settled), $level) !== []; $level++) {
			foreach ($matcher->results($copies, $settled, $library, $level) as $result) {
				if ($result->isSettled()) {
					$settled[$result->copyId] = true;
					foreach ($result->comparable() ?? [] as $row) {
						$compared[$row->fileId] = $row;
					}
				}
			}
		}
		return $compared;
	}

	/** Stores the state; a complete one is looked at again in an hour, an open one at the next run. One found too large stays so until complete, so it is logged once. */
	private function put(string $userId, int $done, int $total, bool $complete, bool $tooLarge = false): void {
		$now = $this->time->getTime();
		$this->states->put($userId, new ReadAheadState($done, $total, $complete, $complete ? $now + self::IDLE_SECONDS : $now, $tooLarge));
	}
}
