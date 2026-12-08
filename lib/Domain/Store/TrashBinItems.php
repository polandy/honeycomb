<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\TrashedFile;
use OCP\IUser;

/** The user's items in the Nextcloud trash bin, found by file id and restored one at a time (ADR 0091). */
interface TrashBinItems {
	/**
	 * Every trash bin item of the user among `$fileIds`; a file id may have several.
	 * @param list<int> $fileIds
	 * @return list<TrashedFile> `originalPath` relative to the user's files, with a leading slash
	 * @throws \RuntimeException when the trash bin app is off for the user
	 */
	public function find(IUser $user, array $fileIds): array;

	/**
	 * Moves the item back to its original path.
	 * @throws \Exception when the trash bin or the storage refuses
	 */
	public function restore(IUser $user, TrashedFile $file): void;
}
