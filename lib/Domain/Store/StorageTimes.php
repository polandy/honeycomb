<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Reads when the storage last changed many files, as Nextcloud's file cache knows it, without a query per file (ADR 0017). */
interface StorageTimes {
	/**
	 * The storage's modification time of each of the files by file id; a file without a row is left out.
	 * @param list<int> $fileIds
	 * @return array<int, int>
	 * @throws \OCP\DB\Exception
	 */
	public function of(array $fileIds): array;
}
