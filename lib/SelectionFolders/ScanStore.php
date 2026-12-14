<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** The module's own tables: folders, files and pairs per user (ADR 0104). */
interface ScanStore extends UserRowStore {
	/** @return list<FolderRow> the folders of the user's last scan, in path order */
	public function folders(string $userId): array;

	/**
	 * Makes the folders those of a new scan, keeping the tick and the trip tag of a folder scanned before; drops the others.
	 * @param array<int, string> $folders path by folder id
	 */
	public function startScan(string $userId, string $scanId, array $folders, int $now): void;

	/** Moves the scan to its next pass; `$scannedAt` when it finished. */
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt): void;

	/** Marks the scan stopped. */
	public function stop(string $userId, string $scanId): void;

	/** Changes a folder's tick or trip tag; false when the user has no such folder. */
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip): bool;

	/** @return list<FileRow> every file row of the user */
	public function files(string $userId): array;

	/**
	 * Makes the rows those of the listing: keeps the values read of an unchanged etag, drops the files no longer listed.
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
}
