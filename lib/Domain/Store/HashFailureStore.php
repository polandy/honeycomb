<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\HashKind;

/** Where the files a hash run could not hash are recorded, one etag per file id and kind, for every user (ADR 0110). */
interface HashFailureStore extends FileRowStore, SharedCacheRows {
	/**
	 * The etag each of `$fileIds` failed at for `$kind`, by file id; a file without a failure is left out.
	 * @param list<int> $fileIds
	 * @return array<int, string>
	 * @throws \OCP\DB\Exception
	 */
	public function find(HashKind $kind, array $fileIds): array;

	/**
	 * Records that `$kind` of the file at `$etag` failed, in place of an earlier failure of that kind.
	 * @throws \OCP\DB\Exception
	 */
	public function record(HashKind $kind, int $fileId, string $etag): void;
}
