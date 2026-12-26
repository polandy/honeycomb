<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** The folders that release the duplicates lock: step 2 moved a copy out of them, and no copy tagged since still waits for it (SELFOLDERS-001.14, DUPLICATES-006.14). */
final readonly class ResolvedFolders implements ReleasedFolders {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
	) {
	}

	#[\Override]
	public function released(string $userId): array {
		$trashed = $this->store->trashedFolders($userId);
		$tagged = $trashed === [] ? [] : $this->taggedSinceTrash($userId, $trashed);
		return $tagged === [] ? $trashed : array_values(array_diff($trashed, $this->waiting($userId, $tagged)));
	}

	/**
	 * The originals with an open tag that step 1 tagged, or found tagged, after the folder's last trash.
	 * @param list<int> $folderIds
	 * @return array<int, array<int, true>> file ids by folder id, only folders with one
	 */
	private function taggedSinceTrash(string $userId, array $folderIds): array {
		$open = [];
		$since = [];
		foreach ($this->store->folderEntries($userId, $folderIds) as $entry) {
			if ($entry->action === LogEntry::TRASHED) {
				unset($since[$entry->folderId]);
				continue;
			}
			$since[$entry->folderId][$entry->fileId] = true;
			if ($entry->action === LogEntry::TAGGED) {
				$open[$entry->folderId][$entry->fileId] = true;
			}
		}
		$tagged = [];
		foreach ($since as $folderId => $files) {
			$tagged[$folderId] = array_intersect_key($files, $open[$folderId] ?? []);
		}
		return array_filter($tagged);
	}

	/**
	 * The folders with a copy of one of the originals that step 2 would move, or whose copies the scan does not know.
	 * @param non-empty-array<int, array<int, true>> $tagged file ids by folder id
	 * @return list<int>
	 */
	private function waiting(string $userId, array $tagged): array {
		$pairs = [];
		foreach ($this->store->pairs($userId) as $pair) {
			if (isset($tagged[$pair->folderId])) {
				$pairs[$pair->copyId] = $pair;
			}
		}
		$copies = ScanService::pictures($this->store->copies($userId));
		$pictures = $copies + ScanService::pictures($this->store->pictureRows($userId, array_merge(...array_map(static fn (PairRow $pair): array => $pair->originals, array_values($pairs)))));
		$scanned = array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
		$waiting = array_diff(array_keys($tagged), $scanned);
		foreach ($copies as $copyId => $rows) {
			$folderId = $rows[0]->folderId ?? null;
			if ($folderId !== null && isset($tagged[$folderId]) && !isset($pairs[$copyId])) {
				$waiting[] = $folderId;
			}
		}
		foreach ($pairs as $pair) {
			$original = TrashablePair::of($pair, $pictures)?->original;
			if ($original !== null && isset($tagged[$pair->folderId][$original->fileId])) {
				$waiting[] = $pair->folderId;
			}
		}
		return array_values(array_unique($waiting));
	}
}
