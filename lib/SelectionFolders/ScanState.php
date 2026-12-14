<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What the user's latest scan and run log say, read once per trash request (SELFOLDERS-005). */
final readonly class ScanState {
	/**
	 * @param array<int, string> $ticked the path of each ticked folder by folder id
	 * @param array<int, FileRow> $files by file id
	 * @param array<int, list<FileRow>> $pictures by picture id
	 * @param array<int, PairRow> $pairs the pairs of the latest scan by copy id
	 * @param list<LogEntry> $entries the tag entries not removed of the originals sent
	 */
	private function __construct(
		private array $ticked,
		private array $files,
		private array $pictures,
		private array $pairs,
		private array $entries,
	) {
	}

	/** @param list<int> $originalIds */
	public static function of(ScanStore $store, string $userId, array $originalIds): self {
		$folders = $store->folders($userId);
		$scanId = $folders[0]->scanId ?? null;
		$ticked = [];
		foreach ($folders as $folder) {
			if ($folder->included) {
				$ticked[$folder->folderId] = $folder->path;
			}
		}
		$files = [];
		foreach ($store->files($userId) as $row) {
			$files[$row->fileId] = $row;
		}
		$pairs = [];
		foreach ($store->pairs($userId) as $pair) {
			if ($pair->scanId === $scanId) {
				$pairs[$pair->copyId] = $pair;
			}
		}
		return new self($ticked, $files, ScanService::pictures(array_values($files)), $pairs, $store->taggedEntries($userId, array_values(array_unique($originalIds))));
	}

	/**
	 * The pair of the latest scan, in a ticked folder, whose copy picture is exactly the files sent; null for any other.
	 * @param non-empty-list<array{fileId: int, etag: string}> $copy
	 */
	public function pairOf(array $copy): ?PairRow {
		$lead = $this->files[$copy[0]['fileId']] ?? null;
		$pair = $lead === null || $lead->kind !== FileRow::COPY ? null : $this->pairs[$lead->pictureId] ?? null;
		if ($pair === null || !isset($this->ticked[$pair->folderId])) {
			return null;
		}
		$known = array_map(static fn (FileRow $row): int => $row->fileId, $this->pictures[$pair->copyId] ?? []);
		$sent = array_column($copy, 'fileId');
		sort($known);
		sort($sent);
		return $known === $sent ? $pair : null;
	}

	/** The etag the scan listed the file at. */
	public function etagOf(int $fileId): ?string {
		return $this->files[$fileId]->etag ?? null;
	}

	/** The pair as step 2 may trash it, null for another class. */
	public function trashable(PairRow $pair): ?TrashablePair {
		return TrashablePair::of($pair, $this->pictures);
	}

	/** Whether the path lies in a ticked selection folder. */
	public function inTickedFolder(string $path): bool {
		foreach ($this->ticked as $folder) {
			if (str_starts_with($path, rtrim($folder, '/') . '/')) {
				return true;
			}
		}
		return false;
	}

	/** The first entry not removed that tagged the file for the folder; null when there is none. */
	public function tagEntry(int $folderId, int $fileId): ?LogEntry {
		foreach ($this->entries as $entry) {
			if ($entry->folderId === $folderId && $entry->fileId === $fileId) {
				return $entry;
			}
		}
		return null;
	}

	/**
	 * The bytes of the files as the scan listed them.
	 * @param list<int> $fileIds
	 */
	public function size(array $fileIds): int {
		return array_sum(array_map(fn (int $fileId): int => $this->files[$fileId]->size ?? 0, $fileIds));
	}
}
