<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\IUser;

/** Reads and trashes the user's folders as they are now (SELFOLDERS-006 *Remove empty folder…*). */
interface FolderTrasher {
	/** Whether the folder holds nothing, hidden files and what the user may not see included; null when it is gone, no folder or cannot be read. */
	public function isEmpty(IUser $user, int $folderId): ?bool;

	/** Moves the folder to the trash bin, never deleting it for good; `NoTrashBin` when the trash bin would not keep it. */
	public function trash(IUser $user, int $folderId): TrashResult;
}
