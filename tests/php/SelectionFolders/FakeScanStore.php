<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderPathOrder;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\ReadNeed;
use OCA\Honeycomb\SelectionFolders\ScanStore;
use OCA\Honeycomb\SelectionFolders\SearchLevels;
use OCA\Honeycomb\SelectionFolders\TagRunRow;

/** The module's tables in memory, as `SelectionFoldersMapper` keeps them. */
final class FakeScanStore implements ScanStore {
	/** @var array<string, array<int, FolderRow>> */
	private array $folders = [];
	/** @var array<string, array<int, FileRow>> */
	private array $files = [];
	/** @var array<string, array<int, PairRow>> */
	private array $pairs = [];
	/** @var array<string, array<string, TagRunRow>> */
	private array $runs = [];
	/** @var array<string, array<string, list<LogEntry>>> */
	private array $log = [];
	/** How often every file row of a user was loaded. */
	public int $fullLoads = 0;
	/** @var list<list<string>> the folders of each load of library rows */
	public array $libraryLoads = [];

	public function __construct(
		private readonly FakeReadAheadStore $ahead = new FakeReadAheadStore(),
	) {
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->folders[$userId], $this->files[$userId], $this->pairs[$userId], $this->runs[$userId], $this->log[$userId]);
	}

	#[\Override]
	public function folders(string $userId): array {
		$folders = array_values($this->folders[$userId] ?? []);
		usort($folders, static fn (FolderRow $a, FolderRow $b): int => FolderPathOrder::compare($a->path, $b->path));
		return $folders;
	}

	#[\Override]
	public function startScan(string $userId, string $scanId, array $folders, int $now): void {
		$kept = [];
		foreach ($folders as $folderId => $path) {
			$old = $this->folders[$userId][$folderId] ?? null;
			$kept[$folderId] = new FolderRow($folderId, $path, $old->included ?? true, $old?->trip, $scanId, 'copies', $now, null, false, $old?->kind, $now);
		}
		$this->folders[$userId] = $kept;
	}

	#[\Override]
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt, int $now): void {
		$this->eachFolder($userId, $scanId, static fn (FolderRow $f): FolderRow => new FolderRow($f->folderId, $f->path, $f->included, $f->trip, $f->scanId, $pass, $f->startedAt, $scannedAt, $f->stopped, $f->kind, $now));
	}

	#[\Override]
	public function stop(string $userId, string $scanId): void {
		$this->eachFolder($userId, $scanId, static fn (FolderRow $f): FolderRow => new FolderRow($f->folderId, $f->path, $f->included, $f->trip, $f->scanId, $f->pass, $f->startedAt, $f->scannedAt, true, $f->kind, $f->workedAt));
	}

	#[\Override]
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip, ?string $kind = null): bool {
		$f = $this->folders[$userId][$folderId] ?? null;
		if ($f === null) {
			return false;
		}
		$this->folders[$userId][$folderId] = new FolderRow($f->folderId, $f->path, $included ?? $f->included, $trip ?? $f->trip, $f->scanId, $f->pass, $f->startedAt, $f->scannedAt, $f->stopped, $kind ?? $f->kind, $f->workedAt);
		return true;
	}

	#[\Override]
	public function files(string $userId): array {
		$this->fullLoads++;
		return $this->sorted($userId);
	}

	/** @return list<FileRow> */
	private function sorted(string $userId): array {
		$files = $this->files[$userId] ?? [];
		ksort($files);
		return array_values($files);
	}

	#[\Override]
	public function replaceFiles(string $userId, array $rows): void {
		$kept = [];
		foreach ($rows as $row) {
			$old = $this->files[$userId][$row->fileId] ?? null;
			$kept[$row->fileId] = $old === null ? $row : $row->filledFrom($old->withoutMissingPixels());
		}
		$this->files[$userId] = [];
		foreach ($this->filled($userId, array_values($kept)) as $row) {
			$this->files[$userId][$row->fileId] = $row;
		}
	}

	#[\Override]
	public function filled(string $userId, array $rows): array {
		$ahead = $this->ahead->all($userId);
		return array_map(static fn (FileRow $row): FileRow => isset($ahead[$row->fileId]) ? $row->filledFrom($ahead[$row->fileId]->withoutFailures()) : $row, $rows);
	}

	#[\Override]
	public function copies(string $userId): array {
		return array_values(array_filter($this->sorted($userId), static fn (FileRow $row): bool => $row->kind === FileRow::COPY));
	}

	#[\Override]
	public function rows(string $userId, array $fileIds): array {
		return array_values(array_filter($this->sorted($userId), static fn (FileRow $row): bool => in_array($row->fileId, $fileIds, true)));
	}

	#[\Override]
	public function pictureRows(string $userId, array $pictureIds): array {
		return array_values(array_filter($this->sorted($userId), static fn (FileRow $row): bool => in_array($row->pictureId, $pictureIds, true)));
	}

	#[\Override]
	public function libraryBelow(string $userId, array $folders): array {
		$this->libraryLoads[] = $folders;
		return SearchLevels::below($this->sorted($userId), $folders);
	}

	#[\Override]
	public function openLibraryIds(string $userId, array $folders): array {
		$need = new ReadNeed($this->copies($userId));
		return array_map(static fn (FileRow $row): int => $row->fileId, array_values(array_filter(SearchLevels::below($this->sorted($userId), $folders), $need->isOpen(...))));
	}

	#[\Override]
	public function libraryPlace(string $userId, array $folders): array {
		$rows = SearchLevels::below($this->sorted($userId), $folders);
		return ['done' => count(array_filter($rows, static fn (FileRow $row): bool => $row->isRead())), 'total' => count($rows)];
	}

	#[\Override]
	public function saveFiles(string $userId, array $rows): void {
		foreach ($rows as $row) {
			$this->files[$userId][$row->fileId] = $row;
		}
	}

	#[\Override]
	public function pairs(string $userId): array {
		return array_values($this->pairs[$userId] ?? []);
	}

	#[\Override]
	public function savePair(string $userId, PairRow $pair): void {
		$old = $this->pairs[$userId][$pair->copyId] ?? null;
		$this->pairs[$userId][$pair->copyId] = new PairRow($pair->copyId, $pair->folderId, $pair->scanId, $pair->rule, $pair->originals, $pair->pixels, $old->excluded ?? false, $old->notACopy ?? false);
	}

	#[\Override]
	public function keepPairs(string $userId, array $copyIds): void {
		$this->pairs[$userId] = array_intersect_key($this->pairs[$userId] ?? [], array_flip($copyIds));
	}

	#[\Override]
	public function setPairFlags(string $userId, int $copyId, ?bool $excluded, ?bool $notACopy): bool {
		$p = $this->pairs[$userId][$copyId] ?? null;
		if ($p === null) {
			return false;
		}
		$this->pairs[$userId][$copyId] = new PairRow($p->copyId, $p->folderId, $p->scanId, $p->rule, $p->originals, $p->pixels, $excluded ?? $p->excluded, $notACopy ?? $p->notACopy);
		return true;
	}

	#[\Override]
	public function startRun(string $userId, string $runId, array $folderIds, int $now): void {
		$this->runs[$userId][$runId] = new TagRunRow($runId, $folderIds, $now);
		$this->log[$userId][$runId] = [];
	}

	#[\Override]
	public function run(string $userId, string $runId): ?TagRunRow {
		return $this->runs[$userId][$runId] ?? null;
	}

	#[\Override]
	public function latestRun(string $userId): ?TagRunRow {
		$runs = $this->runs[$userId] ?? [];
		return $runs === [] ? null : $runs[array_key_last($runs)];
	}

	#[\Override]
	public function logTags(string $userId, string $runId, array $entries): void {
		$this->log[$userId][$runId] = [...($this->log[$userId][$runId] ?? []), ...$entries];
	}

	#[\Override]
	public function markRemoved(string $userId, array $folderIds, array $fileIds, int $now): void {
		$open = static fn (LogEntry $e): bool => $e->action === LogEntry::TAGGED && $e->removedAt === null && in_array($e->folderId, $folderIds, true) && in_array($e->fileId, $fileIds, true);
		foreach ($this->log[$userId] ?? [] as $runId => $entries) {
			$this->log[$userId][$runId] = array_map(static fn (LogEntry $e): LogEntry => $open($e) ? new LogEntry($e->folderId, $e->fileId, $e->tags, $e->action, $e->recordedAt, $now) : $e, $entries);
		}
	}

	/** @return list<LogEntry> the entries of a run in the order recorded, removed ones too */
	public function logEntries(string $userId, string $runId): array {
		return $this->log[$userId][$runId] ?? [];
	}

	#[\Override]
	public function folderEntries(string $userId, array $folderIds): array {
		$found = [];
		foreach ($this->log[$userId] ?? [] as $entries) {
			foreach ($entries as $e) {
				if ($e->removedAt === null && in_array($e->folderId, $folderIds, true)) {
					$found[] = $e;
				}
			}
		}
		usort($found, static fn (LogEntry $a, LogEntry $b): int => $a->recordedAt <=> $b->recordedAt);
		return $found;
	}

	#[\Override]
	public function trashedFolders(string $userId): array {
		$trashed = array_filter(array_merge(...array_values($this->log[$userId] ?? [])), static fn (LogEntry $e): bool => $e->action === LogEntry::TRASHED);
		$ids = array_values(array_unique(array_map(static fn (LogEntry $e): int => $e->folderId, $trashed)));
		sort($ids);
		return $ids;
	}

	#[\Override]
	public function photoFileIds(string $userId, array $fileIds): array {
		return array_values(array_filter($fileIds, fn (int $id): bool => isset($this->files[$userId][$id])));
	}

	#[\Override]
	public function taggedEntries(string $userId, array $fileIds): array {
		return array_values(array_filter($this->fileEntries($userId, $fileIds), static fn (LogEntry $e): bool => $e->action === LogEntry::TAGGED));
	}

	#[\Override]
	public function fileEntries(string $userId, array $fileIds): array {
		$found = [];
		foreach ($this->log[$userId] ?? [] as $runId => $entries) {
			foreach ($entries as $e) {
				if ($e->removedAt === null && in_array($e->fileId, $fileIds, true)) {
					$found[] = new LogEntry($e->folderId, $e->fileId, $e->tags, $e->action, $e->recordedAt, null, $runId);
				}
			}
		}
		return $found;
	}

	#[\Override]
	public function forgetCopies(string $userId, array $copyIds): void {
		$this->pairs[$userId] = array_diff_key($this->pairs[$userId] ?? [], array_flip($copyIds));
		$this->files[$userId] = array_filter($this->files[$userId] ?? [], static fn (FileRow $row): bool => $row->kind !== FileRow::COPY || !in_array($row->pictureId, $copyIds, true));
	}

	#[\Override]
	public function forgetFolder(string $userId, int $folderId): void {
		unset($this->folders[$userId][$folderId]);
		$this->pairs[$userId] = array_filter($this->pairs[$userId] ?? [], static fn (PairRow $pair): bool => $pair->folderId !== $folderId);
		$this->files[$userId] = array_filter($this->files[$userId] ?? [], static fn (FileRow $row): bool => $row->folderId !== $folderId);
	}

	/** @param \Closure(FolderRow): FolderRow $change */
	private function eachFolder(string $userId, string $scanId, \Closure $change): void {
		foreach ($this->folders[$userId] ?? [] as $folderId => $folder) {
			if ($folder->scanId === $scanId) {
				$this->folders[$userId][$folderId] = $change($folder);
			}
		}
	}
}
