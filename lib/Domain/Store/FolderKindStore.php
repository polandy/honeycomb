<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\FolderKind;

/** Where a user's folder-kind overrides are kept, by folder file id (DUPLICATES-008, ADR 0120). */
interface FolderKindStore extends UserRowStore {
	/**
	 * The user's overrides; a stored kind that is no kind any more is left out.
	 * @return array<int, FolderKind> keyed by folder file id
	 * @throws \OCP\DB\Exception
	 */
	public function overrides(string $userId): array;

	/**
	 * Stores `$kind` for the folder, replacing an earlier one.
	 * @throws \OCP\DB\Exception
	 */
	public function set(string $userId, int $folderId, FolderKind $kind): void;

	/**
	 * Removes the folder's override, if any.
	 * @throws \OCP\DB\Exception
	 */
	public function remove(string $userId, int $folderId): void;
}
