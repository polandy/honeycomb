<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/** What the background job read ahead, per user and file (ADR 0131); apart from the scan's rows, so the last scan's facts never change under it. */
interface ReadAheadStore extends UserRowStore {
	/** @return list<int> the ids of the user's files after `$after`, the lowest first, at most `$limit` */
	public function fileIds(string $userId, int $after, int $limit): array;

	/**
	 * The rows of the files, of which only the file id, the etag and the values read count.
	 * @param list<int> $fileIds
	 * @return array<int, FileRow> by file id
	 */
	public function find(string $userId, array $fileIds): array;

	/**
	 * Stores the values read of the rows in place of the files' earlier ones.
	 * @param list<FileRow> $rows
	 */
	public function save(string $userId, array $rows): void;

	/**
	 * Drops the rows of the files.
	 * @param list<int> $fileIds
	 */
	public function drop(string $userId, array $fileIds): void;
}
