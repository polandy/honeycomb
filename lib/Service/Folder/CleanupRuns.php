<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Service\Files\FolderContents;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\CleanupRunNotFoundException;
use OCA\Honeycomb\Service\Trash\CleanupTrash;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Folder;
use OCP\IUser;

/**
 * *Recent cleanups* and the empty source folders of a run, read from the cleanup log (DUPLICATES-006, ADR 0122).
 * @psalm-type RunFolder = array{folderId: int, path: string, copies: int}
 * @psalm-type Run = array{run: string, at: int, copies: int, files: int, bytes: int, folders: list<RunFolder>, left: int, restored: int, gone: int}
 */
final readonly class CleanupRuns {
	/** The most runs *Recent cleanups* lists. */
	public const int MAX_RUNS = 10;
	/** Why a folder may not go: not one of the run's, not empty, or not readable, so it may hold something. */
	public const string NOT_FOUND = 'notFound';
	public const string NOT_EMPTY = 'notEmpty';
	public const string UNREADABLE = 'unreadable';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private CleanupLogStore $log,
		private UserFolderResolver $folders,
		private SettingsService $settings,
		private ITimeFactory $time,
		private FolderContents $contents,
	) {
	}

	/**
	 * The user's runs of the retention window, newest first, at most `MAX_RUNS`, counted in copies.
	 * @return list<Run>
	 * @throws \OCP\DB\Exception
	 */
	public function runs(IUser $user): array {
		$byRun = [];
		foreach ($this->log->since($user->getUID(), $this->time->getTime() - CleanupTrash::RETENTION_SECONDS) as $entry) {
			$byRun[$entry->runId][] = $entry;
		}
		return array_map(self::summary(...), array_keys(array_slice($byRun, 0, self::MAX_RUNS, true)), array_values(array_slice($byRun, 0, self::MAX_RUNS, true)));
	}

	/**
	 * The run's folders that still exist below the user's files and hold nothing, hidden files and what the user may not see included; never the home or a library root.
	 * @return list<array{folderId: int, path: string}>
	 * @throws CleanupRunNotFoundException
	 * @throws \OCP\DB\Exception
	 */
	public function emptyFolders(IUser $user, string $run): array {
		$home = $this->folders->userFolder($user);
		$empty = [];
		foreach ($this->runFolders($user, $run) as $folderId => $path) {
			if ($this->obstacle($user, $home, $folderId) === null) {
				$empty[] = ['folderId' => $folderId, 'path' => $path];
			}
		}
		return $empty;
	}

	/**
	 * Why the folder may not go now, or null when it is an empty folder of the run.
	 * @return self::NOT_FOUND|self::NOT_EMPTY|self::UNREADABLE|null
	 * @throws \OCP\DB\Exception
	 */
	public function refusal(IUser $user, string $run, int $folderId): ?string {
		try {
			$folders = $this->runFolders($user, $run);
		} catch (CleanupRunNotFoundException) {
			return self::NOT_FOUND;
		}
		if (!isset($folders[$folderId])) {
			return self::NOT_FOUND;
		}
		return $this->obstacle($user, $this->folders->userFolder($user), $folderId);
	}

	/**
	 * @return array<int, string> the run's folder paths by folder id
	 * @throws CleanupRunNotFoundException
	 * @throws \OCP\DB\Exception
	 */
	private function runFolders(IUser $user, string $run): array {
		$entries = $this->log->run($user->getUID(), $run);
		if ($entries === []) {
			throw new CleanupRunNotFoundException('No cleanup run ' . $run);
		}
		$folders = [];
		foreach ($entries as $entry) {
			$folders[$entry->folderId] ??= $entry->folder;
		}
		return $folders;
	}

	/**
	 * What keeps a folder of the run, or null when it may go; the home and a library root count as not empty.
	 * @return self::NOT_EMPTY|self::UNREADABLE|null
	 */
	private function obstacle(IUser $user, Folder $home, int $folderId): ?string {
		$folder = $home->getFirstNodeById($folderId);
		$path = $folder instanceof Folder ? $home->getRelativePath($folder->getPath()) : null;
		if (!$folder instanceof Folder || $path === null || $folder->getId() === $home->getId() || $this->holdsRoot($user, $path)) {
			return self::NOT_EMPTY;
		}
		return match ($this->contents->isEmpty($folder)) {
			true => null,
			false => self::NOT_EMPTY,
			null => self::UNREADABLE,
		};
	}

	/** Whether the path is a library root of the user or lies above one. */
	private function holdsRoot(IUser $user, string $path): bool {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$folder = LibraryRootPaths::normalize($path);
		/** @var mixed $root */
		foreach (is_array($roots) ? $roots : [] as $root) {
			if (is_string($root) && LibraryRootPaths::isInside(LibraryRootPaths::normalize($root), $folder)) {
				return true;
			}
		}
		return false;
	}

	/**
	 * @param list<CleanupEntry> $entries
	 * @return Run
	 */
	private static function summary(string|int $run, array $entries): array {
		$copies = [];
		$folders = [];
		foreach ($entries as $entry) {
			$copies[$entry->leadId] ??= $entry;
			if ($entry->leadId === $entry->fileId) {
				$copies[$entry->leadId] = $entry;
			}
		}
		foreach ($copies as $copy) {
			$folders[$copy->folderId] ??= ['folderId' => $copy->folderId, 'path' => $copy->folder, 'copies' => 0];
			$folders[$copy->folderId]['copies']++;
		}
		usort($folders, static fn (array $a, array $b): int => $b['copies'] <=> $a['copies']);
		$states = array_map(static fn (CleanupEntry $copy): CleanupState => $copy->state, array_values($copies));
		return [
			'run' => (string)$run,
			'at' => array_reduce($entries, static fn (int $at, CleanupEntry $entry): int => max($at, $entry->recordedAt), 0),
			'copies' => count($copies),
			'files' => count($entries),
			'bytes' => array_sum(array_map(static fn (CleanupEntry $entry): int => $entry->bytes, $entries)),
			'folders' => $folders,
			'left' => count(array_filter($states, static fn (CleanupState $state): bool => $state === CleanupState::Trashed)),
			'restored' => count(array_filter($states, static fn (CleanupState $state): bool => $state === CleanupState::Restored)),
			'gone' => count(array_filter($states, static fn (CleanupState $state): bool => $state === CleanupState::Gone)),
		];
	}
}
