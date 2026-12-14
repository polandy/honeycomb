<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FolderTrasher;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\IUser;

/** The user's folders in memory: whether each is empty and which were moved to the trash bin. */
final class FakeFolderTrasher implements FolderTrasher {
	/** @var array<int, bool> whether the folder is empty now, by folder id; a folder not listed is gone */
	public array $empty = [];
	/** @var list<int> */
	public array $trashed = [];
	public TrashResult $result = TrashResult::Trashed;

	#[\Override]
	public function isEmpty(IUser $user, int $folderId): ?bool {
		return $this->empty[$folderId] ?? null;
	}

	#[\Override]
	public function trash(IUser $user, int $folderId): TrashResult {
		$this->trashed[] = $folderId;
		return $this->result;
	}
}
