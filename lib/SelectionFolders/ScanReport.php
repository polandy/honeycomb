<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/**
 * The answers of the scan endpoints: a scan's status, and the last scan with the facts of every copy (SELFOLDERS-002 *Chunks*).
 * @psalm-type Place = array{done: int, total: int}
 * @psalm-type Status = array{scanId: string, pass: string, level: int, startedAt: int, scannedAt: ?int, stopped: bool, done: bool, copies: int, passes: array{library: Place, copies: Place, match: Place}, counts: array{documentId: int, contentHash: int, exif: int, left: int}, finished: list<int>}
 * @psalm-type Member = array{fileId: int, path: string, contentHash: ?string, raw: bool, etag: string}
 * @psalm-type Copy = array{fileId: int, folderId: int, members: list<Member>, sidecars: list<array{fileId: int, etag: string, path: string}>, unreadable: bool, rule: ?string, originals: list<array{members: list<Member>, sidecars: list<array{fileId: int, etag: string, path: string}>}>, pixels: ?string, excluded: bool, notACopy: bool}
 * @psalm-type Folder = array{folderId: int, path: string, name: string, included: bool, trip: ?string, kind: string, scanned: bool, originals: list<string>}
 * @psalm-type Latest = array{scan: ?Status, folders: list<Folder>, copies: list<Copy>}
 */
final readonly class ScanReport {
	private const array COUNT_NAMES = ['document-id' => 'documentId', 'content-hash' => 'contentHash', 'exif' => 'exif'];

	public function __construct(
		private ScanStore $store,
	) {
	}

	/**
	 * The pass, the place of every pass, the counts per rule and the folders whose copies are all matched.
	 * @return Status
	 */
	public function status(string $userId, string $scanId): array {
		return $this->statusOf($userId, $this->store->folders($userId), $this->store->copies($userId), $this->scanPairs($userId, $scanId), $scanId);
	}

	/** @return Latest */
	public function latest(string $userId): array {
		$folders = $this->store->folders($userId);
		if ($folders === []) {
			return ['scan' => null, 'folders' => [], 'copies' => []];
		}
		$scanId = $folders[0]->scanId;
		$copies = $this->store->copies($userId);
		$pairs = $this->scanPairs($userId, $scanId);
		$status = $this->statusOf($userId, $folders, $copies, $pairs, $scanId);
		$pictures = ScanService::pictures($copies) + ScanService::pictures($this->store->pictureRows($userId, array_merge(...array_map(static fn (PairRow $pair): array => $pair->originals, array_values($pairs)))));
		$originals = $this->taggedOriginals($userId, $folders);
		return [
			'scan' => $status,
			'folders' => array_map(static fn (FolderRow $folder): array => [
				'folderId' => $folder->folderId,
				'path' => $folder->path,
				'name' => basename($folder->path),
				'included' => $folder->included,
				'trip' => $folder->trip,
				'kind' => $folder->kind ?? CandidateName::folderKind(basename($folder->path)),
				'scanned' => in_array($folder->folderId, $status['finished'], true),
				'originals' => $originals[$folder->folderId] ?? [],
			], $folders),
			'copies' => array_values(array_map(static fn (PairRow $pair): array => [
				'fileId' => $pair->copyId,
				'folderId' => $pair->folderId,
				'members' => self::members($pictures[$pair->copyId] ?? []),
				'sidecars' => self::sidecars($pictures[$pair->copyId] ?? []),
				'unreadable' => array_filter($pictures[$pair->copyId] ?? [], static fn (FileRow $row): bool => $row->unreadable) !== [],
				'rule' => $pair->rule?->value,
				'originals' => array_map(static fn (int $picture): array => ['members' => self::members($pictures[$picture] ?? []), 'sidecars' => self::sidecars($pictures[$picture] ?? [])], $pair->originals),
				'pixels' => $pair->provenPixels($pictures[$pair->copyId] ?? []),
				'excluded' => $pair->excluded,
				'notACopy' => $pair->notACopy,
			], $pairs)),
		];
	}

	/**
	 * @param list<FileRow> $rows a picture's files
	 * @return list<array{fileId: int, etag: string, path: string}>
	 */
	private static function sidecars(array $rows): array {
		return array_values(array_map(static fn (FileRow $row): array => ['fileId' => $row->fileId, 'etag' => $row->etag, 'path' => $row->path], array_filter($rows, static fn (FileRow $row): bool => !$row->isPhoto())));
	}

	/**
	 * The paths of the originals step 1 tagged in any run and did not take off, by selection folder: where the trip's photos lie once the copies are gone (SELFOLDERS-006.3).
	 * @param list<FolderRow> $folders
	 * @return array<int, list<string>>
	 */
	private function taggedOriginals(string $userId, array $folders): array {
		$entries = array_filter($this->store->folderEntries($userId, array_map(static fn (FolderRow $folder): int => $folder->folderId, $folders)), static fn (LogEntry $entry): bool => $entry->action === LogEntry::TAGGED);
		$paths = [];
		foreach ($this->store->rows($userId, array_values(array_unique(array_map(static fn (LogEntry $entry): int => $entry->fileId, $entries)))) as $row) {
			if ($row->kind === FileRow::LIBRARY && $row->isPhoto()) {
				$paths[$row->fileId] = $row->path;
			}
		}
		$byFolder = [];
		foreach ($entries as $entry) {
			if (isset($paths[$entry->fileId])) {
				$byFolder[$entry->folderId][$paths[$entry->fileId]] = true;
			}
		}
		return array_map(static function (array $found): array {
			$list = array_map('strval', array_keys($found));
			sort($list);
			return $list;
		}, $byFolder);
	}

	/** @return array<int, PairRow> the pairs of the scan by copy id */
	private function scanPairs(string $userId, string $scanId): array {
		$pairs = [];
		foreach ($this->store->pairs($userId) as $pair) {
			if ($pair->scanId === $scanId) {
				$pairs[$pair->copyId] = $pair;
			}
		}
		ksort($pairs);
		return $pairs;
	}

	/**
	 * @param list<FolderRow> $folders
	 * @param list<FileRow> $copyRows
	 * @param array<int, PairRow> $pairs
	 * @return Status
	 */
	private function statusOf(string $userId, array $folders, array $copyRows, array $pairs, string $scanId): array {
		$scan = array_values(array_filter($folders, static fn (FolderRow $folder): bool => $folder->scanId === $scanId))[0] ?? null;
		if ($scan === null) {
			throw new ScanNotFoundException("no scan $scanId");
		}
		$copies = ScanService::pictures($copyRows);
		$at = ScanPass::parse($scan->pass);
		$counts = ['documentId' => 0, 'contentHash' => 0, 'exif' => 0, 'left' => 0];
		foreach ($pairs as $pair) {
			$counts[$pair->rule === null ? 'left' : self::COUNT_NAMES[$pair->rule->value]]++;
		}
		return [
			'scanId' => $scanId,
			'pass' => $at->pass,
			'level' => $at->level,
			'startedAt' => $scan->startedAt,
			'scannedAt' => $scan->scannedAt,
			'stopped' => $scan->stopped,
			'done' => $scan->stopped || $at->pass === FolderRow::DONE,
			'copies' => count($copies),
			'passes' => [
				ScanService::LIBRARY => $this->searchedPlace($userId, $at, $folders, $copies, $pairs),
				ScanService::COPIES => self::place($copyRows),
				ScanService::MATCH => ['done' => count($pairs), 'total' => count($copies)],
			],
			'counts' => $counts,
			'finished' => self::finished($folders, $copies, $pairs),
		];
	}

	/**
	 * How many of the rows are read.
	 * @param list<FileRow> $rows
	 * @return array{done: int, total: int}
	 */
	private static function place(array $rows): array {
		return ['done' => count(array_filter($rows, static fn (FileRow $row): bool => $row->isRead())), 'total' => count($rows)];
	}

	/**
	 * The place among the library files the current level searches; once the scan is done, those it read.
	 * @param list<FolderRow> $folders
	 * @param array<int, list<FileRow>> $copies
	 * @param array<int, PairRow> $pairs
	 * @return array{done: int, total: int}
	 */
	private function searchedPlace(string $userId, ScanPass $at, array $folders, array $copies, array $pairs): array {
		if ($at->pass === FolderRow::DONE) {
			$read = $this->store->libraryPlace($userId, [SearchLevels::ROOT])['done'];
			return ['done' => $read, 'total' => $read];
		}
		return $this->store->libraryPlace($userId, array_values(array_unique(SearchLevels::searched(self::paths($folders), SearchLevels::pending($copies, $pairs), $at->level))));
	}

	/**
	 * @param list<FolderRow> $folders
	 * @return array<int, string> path by folder id
	 */
	private static function paths(array $folders): array {
		$paths = [];
		foreach ($folders as $folder) {
			$paths[$folder->folderId] = $folder->path;
		}
		return $paths;
	}

	/**
	 * The folders whose every copy has a pair of the scan, in folder order.
	 * @param list<FolderRow> $folders
	 * @param array<int, list<FileRow>> $copies
	 * @param array<int, PairRow> $pairs
	 * @return list<int>
	 */
	private static function finished(array $folders, array $copies, array $pairs): array {
		$open = [];
		foreach ($copies as $copyId => $rows) {
			if (!isset($pairs[$copyId])) {
				$open[$rows[0]->folderId ?? 0] = true;
			}
		}
		return array_values(array_map(static fn (FolderRow $folder): int => $folder->folderId, array_filter($folders, static fn (FolderRow $folder): bool => !isset($open[$folder->folderId]))));
	}

	/**
	 * The photo members of a picture, rendered first.
	 * @param list<FileRow> $rows
	 * @return list<array{fileId: int, path: string, contentHash: ?string, raw: bool, etag: string}>
	 */
	private static function members(array $rows): array {
		$photos = array_values(array_filter($rows, static fn (FileRow $row): bool => $row->isPhoto()));
		usort($photos, static fn (FileRow $a, FileRow $b): int => [$a->role === FileRow::RAW, $a->fileId] <=> [$b->role === FileRow::RAW, $b->fileId]);
		return array_map(static fn (FileRow $row): array => ['fileId' => $row->fileId, 'path' => $row->path, 'contentHash' => $row->contentHash, 'raw' => $row->role === FileRow::RAW, 'etag' => $row->etag], $photos);
	}
}
