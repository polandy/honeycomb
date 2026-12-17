<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\SaveOrder;

/** Where the one flag of each file is kept, by file id (ADR 0040). */
interface FlagStore extends FileRowStore, UserRowStore {
	/**
	 * The rows of `$fileIds` that have one, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, FileFlag>
	 * @throws \OCP\DB\Exception
	 */
	public function find(array $fileIds): array;

	/**
	 * Writes each flag as its file's whole state, keeping the row's sidecar ETag, in one transaction; an unflagged state without Keep RAW removes the row; with `$order`, a file a newer save of the same page holds is left alone (ADR 0116).
	 * @param list<FileFlag> $flags
	 * @return list<int> the file ids left alone for a newer save of the page
	 * @throws \OCP\DB\Exception
	 */
	public function save(array $flags, ?SaveOrder $order = null): array;

	/**
	 * Sets the sidecar ETag of each file that has a row, leaving its flag alone, in one transaction.
	 * @param array<int, ?string> $etags by file id
	 * @return list<int> the file ids set
	 * @throws \OCP\DB\Exception
	 */
	public function setSidecarEtags(array $etags): array;

	/**
	 * Inserts the flags whose file has no row yet, in one transaction.
	 * @param list<FileFlag> $flags
	 * @return list<int> the file ids inserted
	 * @throws \OCP\DB\Exception
	 */
	public function takeOver(array $flags): array;

	/**
	 * How many rows state unflagged without Keep RAW, which an old save stored instead of removing the row.
	 * @throws \OCP\DB\Exception
	 */
	public function countUnflagged(): int;

	/**
	 * Removes those rows and returns how many went.
	 * @throws \OCP\DB\Exception
	 */
	public function removeUnflagged(): int;

	/**
	 * Removes the rows of `$fileIds`.
	 * @param list<int> $fileIds
	 * @throws \OCP\DB\Exception
	 */
	public function remove(array $fileIds): void;
}
