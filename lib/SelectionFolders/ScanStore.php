<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** The module's own tables: folders, files and pairs per user (ADR 0104). */
interface ScanStore extends UserRowStore {
	/** @return list<FolderRow> the folders of the user's last scan, in the order of their full path (FolderPathOrder) */
	public function folders(string $userId): array;

	/**
	 * Makes the folders those of a new scan, keeping the tick, the trip tag and the kind of a folder scanned before; drops the others.
	 * @param array<int, string> $folders path by folder id
	 */
	public function startScan(string $userId, string $scanId, array $folders, int $now): void;

	/** Moves the scan to its next pass and notes that it worked at `$now`; `$scannedAt` when it finished. */
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt, int $now): void;

	/** Marks the scan stopped. */
	public function stop(string $userId, string $scanId): void;

	/** Changes a folder's tick, trip tag or kind; false when the user has no such folder. */
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip, ?string $kind = null): bool;

	/** @return list<FileRow> every file row of the user */
	public function files(string $userId): array;

	/** @return list<FileRow> the user's copy rows, by file id */
	public function copies(string $userId): array;

	/**
	 * The rows of the files, by file id.
	 * @param list<int> $fileIds
	 * @return list<FileRow>
	 */
	public function rows(string $userId, array $fileIds): array;

	/**
	 * The rows of the pictures.
	 * @param list<int> $pictureIds
	 * @return list<FileRow>
	 */
	public function pictureRows(string $userId, array $pictureIds): array;

	/**
	 * The library rows below any of the folders, by file id.
	 * @param list<string> $folders
	 * @return list<FileRow>
	 */
	public function libraryBelow(string $userId, array $folders): array;

	/**
	 * The library files below any of the folders a scan still has to read, as `ReadNeed` tells, by file id.
	 * @param list<string> $folders
	 * @return list<int>
	 */
	public function openLibraryIds(string $userId, array $folders): array;

	/**
	 * How many library files lie below any of the folders, and how many of them are read.
	 * @param list<string> $folders
	 * @return array{done: int, total: int}
	 */
	public function libraryPlace(string $userId, array $folders): array;

	/**
	 * The rows, filled with what was read ahead of their etag; a failed read ahead fills nothing (ADR 0131).
	 * @param list<FileRow> $rows
	 * @return list<FileRow>
	 */
	public function filled(string $userId, array $rows): array;

	/**
	 * Makes the rows those of the listing: keeps the values read of an unchanged etag, takes those read ahead, drops the files no longer listed.
	 * @param list<FileRow> $rows
	 */
	public function replaceFiles(string $userId, array $rows): void;

	/**
	 * Stores the values read of the rows.
	 * @param list<FileRow> $rows
	 */
	public function saveFiles(string $userId, array $rows): void;

	/** @return list<PairRow> every pair of the user, of any scan */
	public function pairs(string $userId): array;

	/** Stores the match of a copy for the scan, keeping its flags. */
	public function savePair(string $userId, PairRow $pair): void;

	/**
	 * Drops the pairs of copies no longer listed.
	 * @param list<int> $copyIds
	 */
	public function keepPairs(string $userId, array $copyIds): void;

	/** Sets a pair's flags; false when the user has no such pair. */
	public function setPairFlags(string $userId, int $copyId, ?bool $excluded, ?bool $notACopy): bool;

	/**
	 * Starts a tag run over the folders (ADR 0107).
	 * @param list<int> $folderIds
	 */
	public function startRun(string $userId, string $runId, array $folderIds, int $now): void;

	/** The user's run of that id, null when there is none. */
	public function run(string $userId, string $runId): ?TagRunRow;

	/** The user's latest run, null without one. */
	public function latestRun(string $userId): ?TagRunRow;

	/**
	 * Records log entries of a run.
	 * @param list<LogEntry> $entries
	 */
	public function logTags(string $userId, string $runId, array $entries): void;

	/**
	 * Marks the open tag entries of the files for the folders removed, of any run.
	 * @param list<int> $folderIds
	 * @param list<int> $fileIds
	 */
	public function markRemoved(string $userId, array $folderIds, array $fileIds, int $now): void;

	/**
	 * The entries of every run of the user for the folders that are not removed, in the order recorded.
	 * @param list<int> $folderIds
	 * @return list<LogEntry>
	 */
	public function folderEntries(string $userId, array $folderIds): array;

	/**
	 * The folders step 2 trashed a copy out of in any run of the user, by id.
	 * @return list<int>
	 */
	public function trashedFolders(string $userId): array;

	/**
	 * The ids among the files that are photos of the user's scan.
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function photoFileIds(string $userId, array $fileIds): array;

	/**
	 * The entries of any run of the user for the files that are not removed, each with its run id, in the order recorded.
	 * @param list<int> $fileIds
	 * @return list<LogEntry>
	 */
	public function fileEntries(string $userId, array $fileIds): array;

	/**
	 * The entries of any run of the user that tag one of the files and are not removed, each with its run id, in the order recorded.
	 * @param list<int> $fileIds
	 * @return list<LogEntry>
	 */
	public function taggedEntries(string $userId, array $fileIds): array;

	/**
	 * Drops the pairs and the file rows of the copy pictures, once they are in the trash bin.
	 * @param list<int> $copyIds
	 */
	public function forgetCopies(string $userId, array $copyIds): void;

	/** Forgets a folder with its pairs and the copy files the scan lists in it; the log stays. */
	public function forgetFolder(string $userId, int $folderId): void;
}
