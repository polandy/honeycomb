<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\ScanStore;

/** The module's tables in memory, as `SelectionFoldersMapper` keeps them. */
final class FakeScanStore implements ScanStore {
	/** @var array<string, array<int, FolderRow>> */
	private array $folders = [];
	/** @var array<string, array<int, FileRow>> */
	private array $files = [];
	/** @var array<string, array<int, PairRow>> */
	private array $pairs = [];

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->folders[$userId], $this->files[$userId], $this->pairs[$userId]);
	}

	#[\Override]
	public function folders(string $userId): array {
		$folders = array_values($this->folders[$userId] ?? []);
		usort($folders, static fn (FolderRow $a, FolderRow $b): int => $a->path <=> $b->path);
		return $folders;
	}

	#[\Override]
	public function startScan(string $userId, string $scanId, array $folders, int $now): void {
		$kept = [];
		foreach ($folders as $folderId => $path) {
			$old = $this->folders[$userId][$folderId] ?? null;
			$kept[$folderId] = new FolderRow($folderId, $path, $old->included ?? true, $old?->trip, $scanId, 'library', $now, null, false);
		}
		$this->folders[$userId] = $kept;
	}

	#[\Override]
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt): void {
		$this->eachFolder($userId, $scanId, static fn (FolderRow $f): FolderRow => new FolderRow($f->folderId, $f->path, $f->included, $f->trip, $f->scanId, $pass, $f->startedAt, $scannedAt, $f->stopped));
	}

	#[\Override]
	public function stop(string $userId, string $scanId): void {
		$this->eachFolder($userId, $scanId, static fn (FolderRow $f): FolderRow => new FolderRow($f->folderId, $f->path, $f->included, $f->trip, $f->scanId, $f->pass, $f->startedAt, $f->scannedAt, true));
	}

	#[\Override]
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip): bool {
		$f = $this->folders[$userId][$folderId] ?? null;
		if ($f === null) {
			return false;
		}
		$this->folders[$userId][$folderId] = new FolderRow($f->folderId, $f->path, $included ?? $f->included, $trip ?? $f->trip, $f->scanId, $f->pass, $f->startedAt, $f->scannedAt, $f->stopped);
		return true;
	}

	#[\Override]
	public function files(string $userId): array {
		$files = $this->files[$userId] ?? [];
		ksort($files);
		return array_values($files);
	}

	#[\Override]
	public function replaceFiles(string $userId, array $rows): void {
		$kept = [];
		foreach ($rows as $row) {
			$old = $this->files[$userId][$row->fileId] ?? null;
			$kept[$row->fileId] = $old === null ? $row : $old->relisted($row);
		}
		$this->files[$userId] = $kept;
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

	/** @param \Closure(FolderRow): FolderRow $change */
	private function eachFolder(string $userId, string $scanId, \Closure $change): void {
		foreach ($this->folders[$userId] ?? [] as $folderId => $folder) {
			if ($folder->scanId === $scanId) {
				$this->folders[$userId][$folderId] = $change($folder);
			}
		}
	}
}
