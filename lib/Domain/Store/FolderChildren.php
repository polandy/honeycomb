<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCP\Files\Folder;

/** Reads what a folder holds from Nextcloud's file cache with one query, without a node per child (ADR 0099). */
interface FolderChildren {
	/**
	 * The files and folders in `$folder` itself on its own storage, without what is mounted in it.
	 * @return list<array{fileId: int, name: string, mimetype: string}>
	 * @throws FolderChildrenUnreadableException when the rows cannot all be read
	 */
	public function of(Folder $folder): array;
}
